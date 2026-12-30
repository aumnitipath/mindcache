import type { Row } from "../../../shared/bookmarks";
import { all, type Env, owner, sql } from "../../database/db";
import { str, valid, positive } from "../../../shared/validation";
export type Stored = Omit<Row, "tags"> & { tags: string };
export const projection = `SELECT b.*,f.name folder,
(SELECT json_group_array(name) FROM bookmark_tags bt JOIN tags t ON t.id=bt.tag_id WHERE bt.bookmark_id=b.id) tags
FROM bookmarks b JOIN folders f ON b.folder_id=f.id WHERE b.owner_id=?`;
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
		query += ` AND (instr(lower(b.title),lower(?)) OR instr(lower(b.original_url),lower(?)) OR instr(lower(b.note),lower(?)) OR instr(lower(b.original_content),lower(?)) OR EXISTS(SELECT 1 FROM bookmark_tags bt JOIN tags t ON t.id=bt.tag_id WHERE bt.bookmark_id=b.id AND instr(lower(t.name),lower(?))))`;
		args.push(...Array(5).fill(str(f.q, 200)));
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
