import type { Item, Folder } from "../../../shared/bookmarks";
import { all, type Env, owner } from "../../database/db";
import { valid } from "../../../shared/validation";
import { listPage } from "./queries";
export async function backup(e: Env, after?: number, upper?: number) {
	const { items: rows, hasMore } = await listPage(e, {
		view: "all",
		after,
		upper,
	});
	const ancestors = rows.length
		? await all<Pick<Folder, "id" | "name" | "parent_id">>(
				e,
				`WITH RECURSIVE path(id,name,parent_id,depth) AS (
			SELECT id,name,parent_id,1 FROM folders NOT INDEXED
			WHERE id IN (SELECT value FROM json_each(?)) AND owner_id=?
			UNION
			SELECT f.id,f.name,f.parent_id,p.depth+1 FROM path p JOIN folders f ON f.id=p.parent_id
			WHERE f.owner_id=? AND p.depth<12
		) SELECT id,name,parent_id FROM path`,
				JSON.stringify(rows.map((r) => r.folder_id)),
				owner(e),
				owner(e),
			)
		: [];
	const nodes = new Map(ancestors.map((node) => [node.id, node]));
	const items = rows.map((r) => {
		const path: string[] = [];
		let id: number | null = r.folder_id;
		while (id !== null) {
			const node = nodes.get(id);
			valid(node && path.length < 12);
			path.unshift(node.name);
			id = node.parent_id;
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
			...(r.capture_source
				? {
						capture_source: r.capture_source,
						original_content: r.original_content,
					}
				: {}),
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
		next: hasMore ? (rows.at(-1)?.id ?? null) : null,
	};
}
export function csv(items: Item[]) {
	const fields = [
		"original_url",
		"capture_source",
		"original_content",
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
