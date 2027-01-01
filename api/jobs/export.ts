import { Invalid, positive, valid } from "../../shared/validation";
import {
	all,
	type Env,
	type Job,
	maxJobAttempts,
	owner,
	sql,
} from "../database/db";
import { Delivery, type SendBot } from "../integrations/telegram/transport";
import { csv } from "../modules/bookmarks/backup";
import {
	botPage,
	exportTtl,
	manifest,
	startExport,
} from "../modules/bookmarks/export";

type Payload = {
	run?: string;
	part: number;
	ext?: "json" | "csv" | "manifest";
	waitFor?: string[];
	finish?: boolean;
	finalize?: boolean;
	after?: number;
};

const incomplete = "ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่";
const claimed = "owner_id=? AND job_key=? AND worker=?";

async function deliver(
	e: Env,
	j: Job,
	send: SendBot,
	data: string,
	document?: { run: string; file: string },
) {
	// Validate the run at the same instant that the lease authorizes delivery.
	const guard = document
		? `AND EXISTS (
SELECT 1 FROM export_runs r JOIN library_revision l ON l.owner_id=r.owner_id AND l.rev=r.rev
WHERE r.owner_id=jobs.owner_id AND r.run_id=? AND r.expires>? AND r.status='open'
)`
		: "";
	const claim = await sql(
		e,
		"UPDATE jobs SET state='sending' WHERE " +
			claimed +
			" AND state='pending' " +
			guard,
		owner(e),
		j.job_key,
		j.worker,
		...(document ? [document.run, Date.now()] : []),
	).run();
	if (document) valid(claim.meta.changes);
	if (!claim.meta.changes) return;
	try {
		await send(data, undefined, undefined, document?.file);
	} catch (err) {
		throw err instanceof Delivery ? err : new Delivery("unknown");
	}
}

// The notice gets its own delivery attempts even if scheduling exhausted its retries.
function notice(e: Env, j: Job, key: string) {
	return sql(
		e,
		"INSERT OR IGNORE INTO jobs(job_key,owner_id,kind,payload,due) SELECT ?,owner_id,'export_notice','{}',? FROM jobs WHERE " +
			claimed +
			" AND state='pending'",
		"notice:" + key,
		Date.now(),
		owner(e),
		j.job_key,
		j.worker,
	);
}

async function close(
	e: Env,
	j: Job,
	run: string,
	status: "failed" | "unknown" | "complete",
) {
	const guard =
		" AND EXISTS(SELECT 1 FROM jobs WHERE " + claimed + " AND state='pending')";
	const args = [owner(e), run, owner(e), j.job_key, j.worker];
	const revision =
		status === "complete"
			? " AND expires>? AND rev=(SELECT rev FROM library_revision WHERE owner_id=export_runs.owner_id)"
			: "";
	const [closed] = await e.DB.batch([
		sql(
			e,
			"UPDATE export_runs SET status=? WHERE owner_id=? AND run_id=? AND status='open'" +
				guard +
				revision,
			status,
			...args,
			...(status === "complete" ? [Date.now()] : []),
		),
		sql(
			e,
			"UPDATE export_parts SET payload=NULL WHERE owner_id=? AND run_id=? AND payload IS NOT NULL" +
				guard,
			...args,
		),
		...(status === "complete" ? [] : [notice(e, j, run)]),
	]);
	if (status === "complete" && !closed.meta.changes) {
		// Completing the queue job can be retried after the run was closed.
		const finalized = await sql(
			e,
			"SELECT 1 FROM export_runs WHERE owner_id=? AND run_id=? AND status='complete'",
			owner(e),
			run,
		).first();
		valid(finalized);
	}
}

type Child = { key: string; kind: "export" | "document"; payload: Payload };
async function schedule(e: Env, j: Job, run: string, children: Child[]) {
	const claim = [owner(e), j.job_key, j.worker];
	const now = Date.now();
	await e.DB.batch([
		sql(
			e,
			"UPDATE jobs SET state='done',lease=0 WHERE " +
				claimed +
				" AND state='pending'",
			...claim,
		),
		sql(
			e,
			"UPDATE export_runs SET expires=? WHERE owner_id=? AND run_id=? AND expires>? AND status='open' AND EXISTS(SELECT 1 FROM jobs WHERE " +
				claimed +
				" AND state='done')",
			now + exportTtl,
			owner(e),
			run,
			now,
			...claim,
		),
		...children.map(({ key, kind, payload }) =>
			sql(
				e,
				"INSERT OR IGNORE INTO jobs(job_key,owner_id,kind,payload,due) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM jobs WHERE " +
					claimed +
					" AND state='done')",
				key,
				owner(e),
				kind,
				JSON.stringify(payload),
				now,
				...claim,
			),
		),
	]);
}

async function sendPart(
	e: Env,
	j: Job,
	send: SendBot,
	run: string,
	part: number,
	ext: NonNullable<Payload["ext"]>,
) {
	if (ext === "manifest") {
		const data = await manifest(e, run, true);
		await deliver(e, j, send, JSON.stringify(data), {
			run,
			file: "mindcache-" + run + "-manifest.txt",
		});
		return;
	}
	valid(ext === "json" || ext === "csv");
	const page = await botPage(e, run, part);
	const data = ext === "json" ? JSON.stringify(page) : csv(page.items);
	await deliver(e, j, send, data, {
		run,
		file: "mindcache-" + run + "-" + part + "." + ext,
	});
}

async function nextPart(e: Env, j: Job, run: string, part: number) {
	const page = await botPage(e, run, part);
	const key = run + ":" + part;
	const jobs: Child[] = [];
	const waitFor = [];
	if (page.items.length) {
		for (const ext of ["json", "csv"] as const) {
			const document = key + "." + ext;
			waitFor.push(document);
			jobs.push({
				key: document,
				kind: "document",
				payload: { run, part, ext },
			});
		}
	}
	jobs.push({
		key: key + ".next",
		kind: "export",
		payload: { run, part: part + 1, waitFor, finish: !page.next },
	});
	await schedule(e, j, run, jobs);
}

export async function abandonExport(e: Env, j: Job) {
	if (j.kind !== "export" && j.kind !== "document") return;
	const p = JSON.parse(j.payload) as Payload;
	const run = await sql(
		e,
		"SELECT run_id,status FROM export_runs WHERE owner_id=? AND (run_id=? OR bot_key=?)",
		owner(e),
		p.run ?? null,
		j.job_key,
	).first<{ run_id: string; status: string }>();
	if (!run) await notice(e, j, p.run ?? j.job_key.split(/[/.]/)[0]).run();
	// Documents have a dependent job to report failure, as in exportJob.
	else if (j.kind === "export" && run.status !== "complete")
		await close(e, j, run.run_id, "failed");
}

export async function exportJob(e: Env, j: Job, send: SendBot) {
	if (j.kind === "export_notice") return deliver(e, j, send, incomplete);
	const p = JSON.parse(j.payload) as Payload;
	let run = p.run;
	let failure: "failed" | "unknown" = "failed";
	try {
		const part = positive(p.part);
		if (j.kind === "document") {
			valid(run && p.ext);
			return await sendPart(e, j, send, run, part, p.ext);
		}
		if (!run) {
			valid(part === 1 && p.after === undefined && !p.finish);
			run = await startExport(e, j.job_key);
		}
		if (p.waitFor?.length) {
			const previous = await all<{ state: string }>(
				e,
				"SELECT state FROM jobs WHERE owner_id=? AND job_key IN (SELECT value FROM json_each(?))",
				owner(e),
				JSON.stringify(p.waitFor),
			);
			if (previous.some((row) => row.state === "unknown")) {
				failure = "unknown";
				throw new Invalid();
			}
			valid(
				previous.length === p.waitFor.length &&
					previous.every((row) => row.state === "done"),
			);
			await sql(
				e,
				"UPDATE export_parts SET payload=NULL WHERE owner_id=? AND run_id=? AND part_no=? AND payload IS NOT NULL",
				owner(e),
				run,
				part - 1,
			).run();
		}
		if (p.finalize) {
			await close(e, j, run, "complete");
			return;
		}
		if (p.finish) {
			const key = run + ":manifest";
			await schedule(e, j, run, [
				{ key, kind: "document", payload: { run, part, ext: "manifest" } },
				{
					key: key + ".finalize",
					kind: "export",
					payload: { run, part, waitFor: [key], finalize: true },
				},
			]);
			return;
		}
		await nextPart(e, j, run, part);
	} catch (err) {
		// Documents have a dependent job to report failure. Scheduling jobs do not.
		const exhausted = j.kind === "export" && j.attempts >= maxJobAttempts;
		if (!(err instanceof Invalid) && !exhausted) throw err;
		if (!run) await notice(e, j, j.job_key.split(/[/.]/)[0]).run();
		else if (j.kind === "export") await close(e, j, run, failure);
		throw err;
	}
}
