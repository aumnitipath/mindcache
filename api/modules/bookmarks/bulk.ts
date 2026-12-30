import { positive, valid } from "../../../shared/validation";
import { type Env, owner, sql } from "../../database/db";
import type { Patch } from "../../../shared/bookmarks";

export async function bulk(
	e: Env,
	items: { id: number; version: number }[],
	patch: Patch,
) {
	valid(Array.isArray(items) && items.length >= 1 && items.length <= 10);
	const ids = items.map((item) => {
		valid(item && typeof item === "object");
		positive(item.version);
		return positive(item.id);
	});
	valid(new Set(ids).size === items.length);
	valid(patch && typeof patch === "object" && Object.keys(patch).length === 1);
	let set: string,
		value: number | null,
		restore = false,
		folder: number | null = null;
	if (patch.folder_id !== undefined) {
		folder = value = positive(patch.folder_id);
		set =
			"folder_id=?,folder_locked=iif(folder_id=?,folder_locked,1),source=iif(folder_id=?,source,'manual')";
	} else if (patch.is_read !== undefined) {
		valid(patch.is_read === 0 || patch.is_read === 1);
		set = "is_read=?";
		value = patch.is_read;
	} else {
		restore = patch.deleted_at === null;
		value = restore ? null : positive(patch.deleted_at);
		set = "deleted_at=?";
	}
	// Freeze the entire eligible set before changing versions in this statement.
	const result = await sql(
		e,
		`WITH eligible AS MATERIALIZED (
 SELECT b.id FROM json_each(?) i JOIN bookmarks b ON b.id=json_extract(i.value,'$.id')
 WHERE b.owner_id=? AND b.version=json_extract(i.value,'$.version')
 AND b.deleted_at IS ${restore ? "NOT" : ""} NULL
 AND (? IS NULL OR EXISTS (SELECT 1 FROM folders WHERE owner_id=? AND id=?))
 )
 UPDATE bookmarks SET ${set},version=version+1
 WHERE id IN (SELECT id FROM eligible) AND (SELECT count(*) FROM eligible)=? RETURNING id`,
		JSON.stringify(items),
		owner(e),
		folder,
		owner(e),
		folder,
		value,
		...(folder === null ? [] : [folder, folder]),
		items.length,
	).all();
	valid(result.results.length === items.length);
	return { updated: result.results.length };
}
