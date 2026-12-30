import type { Item } from "../../../shared/bookmarks";
import type { Env } from "../../database/db";
import { folders } from "../folders/tree";
import { listPage } from "./queries";
export async function backup(e: Env, after?: number, upper?: number) {
	const nodes = await folders(e),
		{ items: rows, hasMore } = await listPage(e, { view: "all", after, upper });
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
