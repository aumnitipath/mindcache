import type { Item } from "../../../shared/bookmarks";
import { positive, valid } from "../../../shared/validation";
import { all, type Env, hash, owner, sql } from "../../database/db";
import { backup } from "./backup";

export const exportTtl = 86_400_000;
const maxPartBytes = 512 * 1024;
type Run = {
	run_id: string;
	upper_id: number;
	bot_key: string | null;
	status: string;
};
type Part = {
	part_no: number;
	cursor: number | null;
	next_id: number | null;
	item_count: number;
	checksum: string;
	payload: string | null;
};
export type ExportPage = {
	run: string;
	part: number;
	version: 1;
	items: Item[];
	next: number | null;
	checksum: string;
};
type Manifest = {
	run: string;
	parts: number;
	items: number;
	checksums: string[];
};

export async function startExport(e: Env, botKey: string | null = null) {
	const o = owner(e);
	const run = crypto.randomUUID();
	await e.DB.batch([
		sql(e, "INSERT OR IGNORE INTO library_revision(owner_id) VALUES(?)", o),
		sql(
			e,
			`INSERT OR IGNORE INTO export_runs(owner_id,run_id,rev,upper_id,bot_key,expires)
SELECT owner_id,?,rev,coalesce((SELECT max(id) FROM bookmarks WHERE owner_id=?),0),?,?
FROM library_revision WHERE owner_id=?`,
			run,
			o,
			botKey,
			Date.now() + exportTtl,
			o,
		),
	]);
	if (!botKey) return run;
	const existing = await sql(
		e,
		"SELECT run_id FROM export_runs WHERE owner_id=? AND bot_key=?",
		o,
		botKey,
	).first<string>("run_id");
	valid(existing);
	return existing;
}

async function currentRun(e: Env, run: string, bot: boolean) {
	const row = await sql(
		e,
		`SELECT r.run_id,r.upper_id,r.bot_key,r.status FROM export_runs r
JOIN library_revision l ON l.owner_id=r.owner_id AND l.rev=r.rev
WHERE r.owner_id=? AND r.run_id=? AND r.expires>? AND r.status IN ('open','complete')`,
		owner(e),
		run,
		Date.now(),
	).first<Run>();
	valid(
		row && (row.bot_key !== null) === bot && (!bot || row.status === "open"),
	);
	return row;
}

async function readPart(e: Env, run: string, part: number) {
	return sql(
		e,
		"SELECT * FROM export_parts WHERE owner_id=? AND run_id=? AND part_no=?",
		owner(e),
		run,
		part,
	).first<Part>();
}

async function materialize(
	e: Env,
	run: string,
	part: number,
	bot: boolean,
): Promise<ExportPage> {
	const state = await currentRun(e, run, bot);
	const previous = part === 1 ? null : await readPart(e, run, part - 1);
	valid(part === 1 || previous?.next_id);
	const cursor = previous?.next_id ?? null;
	const saved = await readPart(e, run, part);
	if (saved?.payload) {
		const result = JSON.parse(saved.payload) as ExportPage;
		await currentRun(e, run, bot);
		return result;
	}
	valid(!bot || !saved);
	const data = await backup(e, cursor ?? undefined, state.upper_id);
	valid(part === 1 || data.items.length > 0);
	const page = {
		run,
		part,
		version: 1 as const,
		items: data.items,
		next: data.next ? part + 1 : null,
	};
	const json = JSON.stringify(page);
	valid(new TextEncoder().encode(json).length <= maxPartBytes);
	const checksum = await hash(json);
	const result = { ...page, checksum };
	if (!saved) {
		await sql(
			e,
			`INSERT OR IGNORE INTO export_parts(owner_id,run_id,part_no,cursor,next_id,item_count,checksum,payload)
SELECT r.owner_id,r.run_id,?,?,?,?,?,? FROM export_runs r
JOIN library_revision l ON l.owner_id=r.owner_id AND l.rev=r.rev
WHERE r.owner_id=? AND r.run_id=? AND r.status='open' AND r.expires>?`,
			part,
			cursor,
			data.next,
			data.items.length,
			checksum,
			bot ? JSON.stringify(result) : null,
			owner(e),
			run,
			Date.now(),
		).run();
	}
	const stored = saved ?? (await readPart(e, run, part));
	valid(stored && stored.checksum === checksum && stored.next_id === data.next);
	await currentRun(e, run, bot);
	return result;
}

export async function botPage(e: Env, run: string, part: number) {
	return materialize(e, run, part, true);
}

export async function manifest(
	e: Env,
	run: string,
	bot: boolean,
): Promise<Manifest> {
	await currentRun(e, run, bot);
	const parts = await all<Part>(
		e,
		"SELECT part_no,cursor,next_id,item_count,checksum FROM export_parts WHERE owner_id=? AND run_id=? ORDER BY part_no",
		owner(e),
		run,
	);
	valid(parts.length && parts.at(-1)?.next_id === null);
	let items = 0;
	const checksums: string[] = [];
	for (const [i, part] of parts.entries()) {
		valid(
			part.part_no === i + 1 && part.cursor === (parts[i - 1]?.next_id ?? null),
		);
		valid(i === parts.length - 1 || (part.item_count === 10 && part.next_id));
		items += part.item_count;
		if (part.item_count) checksums.push(part.checksum);
	}
	await currentRun(e, run, bot);
	return { run, parts: checksums.length, items, checksums };
}

export async function exportPage(
	e: Env,
	run?: string,
	part = 1,
): Promise<ExportPage & { manifest?: Manifest }> {
	positive(part);
	valid(run ? /^[a-f0-9-]{36}$/.test(run) : part === 1);
	const id = run ?? (await startExport(e));
	const page = await materialize(e, id, part, false);
	if (page.next) return page;
	const final = await manifest(e, id, false);
	await sql(
		e,
		`UPDATE export_runs SET status='complete' WHERE owner_id=? AND run_id=? AND status='open'
AND expires>? AND rev=(SELECT rev FROM library_revision WHERE owner_id=export_runs.owner_id)`,
		owner(e),
		id,
		Date.now(),
	).run();
	await currentRun(e, id, false);
	return { ...page, manifest: final };
}

export async function cleanupExports(e: Env) {
	await sql(
		e,
		`DELETE FROM export_runs WHERE owner_id=? AND run_id IN (
SELECT run_id FROM export_runs WHERE owner_id=? AND expires<=? ORDER BY expires LIMIT 20
)`,
		owner(e),
		owner(e),
		Date.now(),
	).run();
}
