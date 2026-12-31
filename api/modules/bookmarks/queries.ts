import type { Rediscovery, Row } from "../../../shared/bookmarks";
import { all, type Env, owner, sql } from "../../database/db";
import { str, valid, positive } from "../../../shared/validation";
export type Stored = Omit<Row, "tags"> & { tags: string };
const columns = `b.*,f.name folder,
(SELECT json_group_array(name) FROM bookmark_tags bt JOIN tags t ON t.id=bt.tag_id WHERE bt.bookmark_id=b.id AND t.owner_id=b.owner_id) tags`;
const source =
	"FROM bookmarks b JOIN folders f ON b.folder_id=f.id AND f.owner_id=b.owner_id WHERE b.owner_id=?";
export const projection = `SELECT ${columns} ${source}`;
export function decode(r: Stored): Row {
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
		capture_source: r.capture_source,
		original_content: r.original_content,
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
// Bangkok has a fixed UTC+7 offset. The same local time seven days ago
// is exactly 168 hours earlier, including across month and year boundaries.
export function rediscover(e: Env, now = Date.now()) {
	return all<Rediscovery>(
		e,
		`SELECT id,title,created_at,original_url,
			CASE WHEN original_url='' THEN original_content END original_content
		FROM bookmarks INDEXED BY unread
		WHERE owner_id=? AND deleted_at IS NULL AND is_read=0 AND created_at<?
		ORDER BY created_at,id LIMIT 3`,
		owner(e),
		now - 7 * 86_400_000,
	);
}

export type Filter = {
	q?: string;
	summary?: boolean;
	tag?: string;
	folder?: number;
	view?: string;
	page?: number;
	after?: number;
	upper?: number;
	cursor?: string;
};
// instr treats %, _ and backslashes literally. A missing field cannot match.
function searchRank(summary: boolean) {
	const fields = ["b.title", "b.note", "b.original_url", "b.original_content"];
	if (summary) fields.push("b.summary");
	const position = (field: string) =>
		`CASE coalesce(instr(lower(${field}),q),0) WHEN 0 THEN 3 WHEN 1 THEN 1 ELSE 2 END`;
	return `CASE WHEN lower(b.title)=q THEN 0 ELSE min(
		${fields.map(position).join(",")},
		coalesce((SELECT min(CASE WHEN lower(t.name)=q THEN 0 ELSE ${position("t.name")} END)
			FROM bookmark_tags bt JOIN tags t ON t.id=bt.tag_id
			WHERE bt.bookmark_id=b.id AND t.owner_id=b.owner_id),3)
	) END`;
}

async function selectRows(e: Env, f: Filter, paged: boolean) {
	let query = "";
	const term = str(f.q ?? "", 200);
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
			" AND EXISTS(SELECT 1 FROM bookmark_tags bt JOIN tags t ON t.id=bt.tag_id WHERE bt.bookmark_id=b.id AND t.owner_id=b.owner_id AND t.name=?)";
		args.push(str(f.tag, 40));
	}
	// Old Telegram search pages carry either an offset or an id-only cursor.
	const legacy = !!f.cursor && /^[1-9]\d*$/.test(f.cursor);
	const legacyOffset = paged && !!f.page && !f.cursor;
	const ranked = !!term && !legacy && !legacyOffset && f.view !== "random";
	let upper = f.upper;
	if (upper !== undefined) valid(Number.isSafeInteger(upper) && upper >= 0);
	if (legacy) {
		valid(paged);
		upper = Math.min(upper ?? Infinity, positive(Number(f.cursor)) - 1);
	}
	if (f.after) upper = Math.min(upper ?? Infinity, positive(f.after) - 1);
	if (upper !== undefined) {
		query += " AND b.id<=?";
		args.push(upper);
	}
	if (term) {
		// Score compact id/rank pairs once. Fetch full rows and tags only for this page.
		query = `WITH needle(q) AS (SELECT lower(?)), scored AS MATERIALIZED (
			SELECT b.id, ${searchRank(!!f.summary)} AS rank FROM needle,
			bookmarks b WHERE b.owner_id=?${query}
		), hits AS (SELECT id,rank FROM scored WHERE rank<3`;
		args.unshift(term);
	} else query = source + query;
	if (f.cursor && !legacy) {
		const parts = /^([0-2]):([1-9]\d*)$/.exec(f.cursor);
		valid(paged && ranked && parts);
		query += " AND (rank>? OR (rank=? AND id<?))";
		args.push(Number(parts[1]), Number(parts[1]), positive(Number(parts[2])));
	}
	const order = ranked ? "rank, id DESC" : "id DESC";
	query +=
		f.view === "random"
			? " ORDER BY random() LIMIT 1"
			: ` ORDER BY ${term ? order : "b.id DESC"} LIMIT ${paged ? 11 : 10}`;
	if (f.view !== "random" && (!paged || legacyOffset)) {
		query += " OFFSET ?";
		args.push(10 * (positive(f.page ?? 1) - 1));
	}
	if (term) {
		query += `) SELECT ${columns}${ranked ? ",hits.rank" : ""}
			FROM hits JOIN bookmarks b ON b.id=hits.id
			JOIN folders f ON f.id=b.folder_id AND f.owner_id=b.owner_id
			WHERE b.owner_id=? ORDER BY ${ranked ? "hits.rank," : ""} b.id DESC`;
		args.push(owner(e));
	} else query = `SELECT ${columns} ${query}`;
	return all<Stored & { rank?: number }>(e, query, ...args);
}
export async function list(e: Env, f: Filter) {
	return (await selectRows(e, f, false)).map(decode);
}
export async function listPage(e: Env, f: Filter) {
	const rows = await selectRows(e, f, true);
	const last = rows.length > 10 ? rows[9] : undefined;
	return {
		items: rows.slice(0, 10).map(decode),
		hasMore: !!last,
		nextCursor: last
			? last.rank === undefined
				? String(last.id)
				: `${last.rank}:${last.id}`
			: null,
	};
}
export const tags = (e: Env) =>
	all<{ name: string }>(
		e,
		"SELECT DISTINCT name FROM tags JOIN bookmark_tags ON tag_id=tags.id WHERE owner_id=? ORDER BY name",
		owner(e),
	);
export async function stats(e: Env) {
	return sql(
		e,
		"SELECT count(*) total,coalesce(sum(1-is_read),0) unread,coalesce(sum(favorite),0) favorites FROM bookmarks WHERE owner_id=? AND deleted_at IS NULL",
		owner(e),
	).first();
}
