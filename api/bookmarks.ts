import { all, type Env, owner, sql } from "./db";
import { str, valid, positive } from "../shared/validation";
import { rule, type parse } from "./url";
import { canonical, url } from "../shared/url";
import {
	cleanTags,
	normalize,
	type Folder,
	type Patch,
	type Row,
	type Item,
} from "../shared/bookmarks";

type Stored = Omit<Row, "tags"> & { tags: string };
const projection = `SELECT b.*,f.name folder,
(SELECT json_group_array(name) FROM bookmark_tags bt JOIN tags t ON t.id=bt.tag_id WHERE bt.bookmark_id=b.id) tags
FROM bookmarks b JOIN folders f ON b.folder_id=f.id WHERE b.owner_id=?`;
function decode(r: Stored): Row {
	const {
		source,
		id,
		original_url,
		title,
		folder,
		folder_id,
		note,
		favorite,
		is_read,
		version,
		deleted_at,
		created_at,
		summary,
		link_status,
	} = r;
	return {
		source,
		id,
		original_url,
		title,
		folder,
		folder_id,
		note,
		favorite,
		is_read,
		version,
		deleted_at,
		created_at,
		summary,
		link_status,
		tags: JSON.parse(r.tags),
	};
}
export async function get(e: Env, id: number) {
	const row = await sql(
		e,
		projection + " AND b.id=?",
		owner(e),
		positive(id),
	).first<Stored>();
	valid(row);
	return decode(row);
}
export type Filter = {
	q?: string;
	tag?: string;
	folder?: number;
	view?: string;
	page?: number;
	after?: number;
};
export async function list(e: Env, f: Filter) {
	let query = projection;
	const args: unknown[] = [owner(e)];
	if (f.view !== "all")
		query +=
			f.view === "trash"
				? " AND b.deleted_at IS NOT NULL"
				: " AND b.deleted_at IS NULL";
	if (f.view === "fav") query += " AND b.favorite=1";
	if (f.view === "unread") query += " AND b.is_read=0";
	if (f.folder) {
		query += " AND b.folder_id=?";
		args.push(positive(f.folder));
	}
	if (f.tag) {
		query +=
			" AND EXISTS(SELECT 1 FROM bookmark_tags bt JOIN tags t ON t.id=bt.tag_id WHERE bt.bookmark_id=b.id AND t.name=?)";
		args.push(str(f.tag, 40));
	}
	if (f.q) {
		query += ` AND (instr(lower(b.title),lower(?)) OR instr(lower(b.original_url),lower(?)) OR instr(lower(b.note),lower(?)) OR EXISTS(SELECT 1 FROM bookmark_tags bt JOIN tags t ON t.id=bt.tag_id WHERE bt.bookmark_id=b.id AND instr(lower(t.name),lower(?))))`;
		args.push(...Array(4).fill(str(f.q, 200)));
	}
	if (f.after) {
		query += " AND b.id<?";
		args.push(positive(f.after));
	}
	query +=
		f.view === "random"
			? " ORDER BY random() LIMIT 1"
			: " ORDER BY b.id DESC LIMIT 10 OFFSET ?";
	if (f.view !== "random") args.push(10 * (positive(f.page ?? 1) - 1));
	return (await all<Stored>(e, query, ...args)).map(decode);
}
export const folders = (e: Env) =>
	all<Folder>(
		e,
		"SELECT id,name,parent_id,version FROM folders WHERE owner_id=? ORDER BY name",
		owner(e),
	);
export const tags = (e: Env) =>
	all<{ name: string }>(
		e,
		"SELECT DISTINCT name FROM tags JOIN bookmark_tags ON tag_id=tags.id WHERE owner_id=? ORDER BY name",
		owner(e),
	);
function tagStatements(e: Env, stamp: string, names: string[]) {
	const encoded = JSON.stringify(cleanTags(names));
	return [
		sql(
			e,
			"DELETE FROM bookmark_tags WHERE bookmark_id IN (SELECT id FROM bookmarks WHERE owner_id=? AND stamp=?)",
			owner(e),
			stamp,
		),
		sql(
			e,
			"INSERT OR IGNORE INTO tags(owner_id,name) SELECT ?,value FROM json_each(?) WHERE EXISTS(SELECT 1 FROM bookmarks WHERE owner_id=? AND stamp=?)",
			owner(e),
			encoded,
			owner(e),
			stamp,
		),
		sql(
			e,
			"INSERT OR IGNORE INTO bookmark_tags SELECT b.id,t.id FROM bookmarks b JOIN tags t ON t.owner_id=b.owner_id WHERE b.owner_id=? AND b.stamp=? AND t.name IN (SELECT value FROM json_each(?))",
			owner(e),
			stamp,
			encoded,
		),
	];
}
export async function ensureFolder(e: Env, path: string[]) {
	valid(path.length > 0 && path.length <= 12);
	let parent: number | null = null;
	for (const name of path) {
		const result: D1Result<{ id: number }>[] = await e.DB.batch([
			sql(
				e,
				"INSERT OR IGNORE INTO folders(owner_id,name,parent_id) VALUES(?,?,?)",
				owner(e),
				name,
				parent,
			),
			sql(
				e,
				"SELECT id FROM folders WHERE owner_id=? AND name=? AND parent_id IS ?",
				owner(e),
				name,
				parent,
			),
		]);
		parent = result[1].results[0].id;
	}
	return positive(parent);
}
type PendingEdit = { conversation: string; ttl: number };
async function insert(
	e: Env,
	items: Item[],
	update?: number,
	feedFolder?: number,
	lease?: string,
	pendingEdit?: PendingEdit,
) {
	const nonce = crypto.randomUUID(),
		o = owner(e);
	const batch: D1PreparedStatement[] = [];
	if (update !== undefined)
		batch.push(
			sql(
				e,
				"INSERT INTO processed_updates VALUES(?,?,?) ON CONFLICT(update_id) DO UPDATE SET nonce=excluded.nonce WHERE processed_updates.nonce=?",
				update,
				nonce,
				Date.now(),
				lease ?? null,
			),
		);
	// Consume only the edit observed by this update, atomically with the save.
	if (update !== undefined && pendingEdit)
		batch.push(
			sql(
				e,
				`UPDATE settings SET conversation=NULL,ttl=NULL WHERE owner_id=? AND conversation=? AND ttl=?
AND EXISTS(SELECT 1 FROM processed_updates WHERE update_id=? AND nonce=?)`,
				o,
				pendingEdit.conversation,
				pendingEdit.ttl,
				update,
				nonce,
			),
		);
	const indices: number[] = [];
	const paths = new Map<string, number>();
	for (const item of items) {
		const i = normalize(item),
			key = canonical(i.original_url),
			path = JSON.stringify(i.path);
		const folder =
			feedFolder ?? paths.get(path) ?? (await ensureFolder(e, i.path));
		paths.set(path, folder);
		const stamp = crypto.randomUUID();
		indices.push(batch.length);
		batch.push(
			sql(
				e,
				`INSERT INTO bookmarks(owner_id,original_url,canonical_url,title,note,folder_id,favorite,is_read,created_at,deleted_at,summary,stamp,source)
SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE (? IS NULL OR EXISTS(SELECT 1 FROM processed_updates WHERE update_id=? AND nonce=?))
ON CONFLICT(owner_id,canonical_url) DO NOTHING`,
				o,
				i.original_url,
				key,
				i.title,
				i.note,
				folder,
				i.favorite,
				i.is_read,
				i.created_at,
				i.deleted_at,
				i.summary,
				stamp,
				update === undefined ? "manual" : "rule",
				update ?? null,
				update ?? null,
				nonce,
			),
		);
		if (i.tags.length) batch.push(...tagStatements(e, stamp, i.tags));
		if (update !== undefined)
			batch.push(
				sql(
					e,
					`INSERT INTO jobs(job_key,owner_id,kind,payload,due) SELECT ?,?,'metadata',json_object('id',id),? FROM bookmarks WHERE owner_id=? AND stamp=?`,
					stamp,
					o,
					Date.now(),
					o,
					stamp,
				),
			);
		batch.push(sql(e, projection + " AND b.canonical_url=?", o, key));
	}
	if (!batch.length) return [];
	const results = await e.DB.batch<Stored>(batch);
	if (update !== undefined && !results[0].meta.changes) return [];
	return indices.map((idx, n) => ({
		added: !!results[idx].meta.changes,
		row: decode(results[(indices[n + 1] ?? results.length) - 1].results[0]),
	}));
}
export function save(
	e: Env,
	id: number,
	p: Pick<ReturnType<typeof parse>, "urls" | "tags" | "note" | "skipped">,
	lease?: string,
	pendingEdit?: PendingEdit,
) {
	return insert(
		e,
		p.urls.map((raw) => ({
			original_url: raw,
			title: url(raw).hostname,
			path: [rule(raw)],
			tags: p.tags,
			note: p.note,
			created_at: Date.now(),
			deleted_at: null,
			summary: null,
			favorite: 0,
			is_read: 0,
		})),
		id,
		undefined,
		lease,
		pendingEdit,
	);
}
export async function merge(
	e: Env,
	raw: Item[],
	commit: boolean,
	feedFolder?: number,
) {
	valid(Array.isArray(raw) && raw.length <= 10);
	const items = raw.map(normalize);
	if (commit)
		return (await insert(e, items, undefined, feedFolder)).filter(
			(x) => x.added,
		).length;
	const keys = [...new Set(items.map((i) => canonical(i.original_url)))];
	const found = await sql(
		e,
		"SELECT count(*) n FROM bookmarks WHERE owner_id=? AND canonical_url IN (SELECT value FROM json_each(?))",
		owner(e),
		JSON.stringify(keys),
	).first<number>("n");
	return keys.length - (found ?? 0);
}
export async function backup(e: Env, after?: number) {
	const nodes = await folders(e),
		rows = await list(e, { view: "all", after });
	const items = rows.map((r) => {
		const path: string[] = [];
		let node = nodes.find((f) => f.id === r.folder_id);
		while (node && path.length < 12) {
			path.unshift(node.name);
			const parent = node.parent_id;
			node = nodes.find((f) => f.id === parent);
		}
		const {
			title,
			note,
			original_url,
			favorite,
			is_read,
			tags,
			created_at,
			deleted_at,
			summary,
		} = r;
		return {
			title,
			note,
			original_url,
			favorite,
			is_read,
			tags,
			created_at,
			deleted_at,
			summary,
			path,
		};
	});
	return {
		version: 1,
		items,
		next: rows.length === 10 ? rows.at(-1)?.id : null,
	};
}
export function csv(items: Item[]) {
	const fields = [
		"original_url",
		"title",
		"note",
		"tags",
		"path",
		"favorite",
		"is_read",
		"created_at",
		"deleted_at",
		"summary",
	] as const;
	const quote = (s: string) =>
		'"' +
		(/^[\s]*[=+@-]|^[\t\r\n]/.test(s) ? "'" : "") +
		s.replaceAll('"', '""') +
		'"';
	return (
		"\ufeff" +
		[
			fields.join(","),
			...items.map((i) =>
				fields.map((k) => quote(String(i[k] ?? ""))).join(","),
			),
		].join("\r\n")
	);
}
export async function edit(
	e: Env,
	r: Pick<Row, "id" | "version">,
	p: Patch,
	source = "manual",
	reply?: PendingEdit & { updateId: number; lease: string },
) {
	valid(p && Object.keys(p).length);
	const fields = ["version=version+1", "stamp=?"],
		stamp = crypto.randomUUID(),
		args: unknown[] = [stamp];
	for (const [k, v] of Object.entries(p)) {
		if (k === "tags") continue;
		valid(
			[
				"title",
				"note",
				"folder_id",
				"favorite",
				"is_read",
				"deleted_at",
				"summary",
			].includes(k),
		);
		if (k === "folder_id") {
			valid(
				await sql(
					e,
					"SELECT 1 FROM folders WHERE owner_id=? AND id=?",
					owner(e),
					positive(v),
				).first(),
			);
		} else if (k === "favorite" || k === "is_read") valid(v === 1 || v === 0);
		else if (k === "deleted_at") valid(v === null || positive(v));
		else {
			const value = str(v, k === "note" ? 1500 : 250);
			valid(k !== "title" || value);
		}
		fields.push(k + "=?");
		args.push(v);
	}
	if (
		p.title !== undefined ||
		p.folder_id !== undefined ||
		p.tags !== undefined
	) {
		fields.push("source=?");
		args.push(source);
	}
	// A retried edit must never be reinterpreted as a new link after a partial write.
	const guard = reply
		? ` AND EXISTS(SELECT 1 FROM settings WHERE owner_id=? AND conversation=? AND ttl=?)
AND EXISTS(SELECT 1 FROM processed_updates WHERE update_id=? AND nonce=?)`
		: "";
	const batch = [
		sql(
			e,
			"UPDATE bookmarks SET " +
				fields.join(",") +
				" WHERE id=? AND owner_id=? AND version=?" +
				guard,
			...args,
			positive(r.id),
			owner(e),
			positive(r.version),
			...(reply
				? [owner(e), reply.conversation, reply.ttl, reply.updateId, reply.lease]
				: []),
		),
		...(p.tags !== undefined ? tagStatements(e, stamp, p.tags) : []),
	];
	if (reply) {
		const changed =
			" AND EXISTS(SELECT 1 FROM bookmarks WHERE owner_id=? AND stamp=?)";
		batch.push(
			sql(
				e,
				"UPDATE settings SET conversation=NULL,ttl=NULL WHERE owner_id=?" +
					changed,
				owner(e),
				owner(e),
				stamp,
			),
			sql(
				e,
				"UPDATE processed_updates SET nonce='done' WHERE update_id=? AND nonce=?" +
					changed,
				reply.updateId,
				reply.lease,
				owner(e),
				stamp,
			),
		);
	}
	const result = await e.DB.batch(batch);
	valid(result[0].meta.changes);
	return get(e, r.id);
}
export async function stats(e: Env) {
	return sql(
		e,
		"SELECT count(*) total,coalesce(sum(1-is_read),0) unread,coalesce(sum(favorite),0) favorites FROM bookmarks WHERE owner_id=? AND deleted_at IS NULL",
		owner(e),
	).first();
}
