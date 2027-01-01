import type { Folder } from "../../../shared/bookmarks";
import { all, type Env, owner, sql } from "../../database/db";
import { positive, valid, str } from "../../../shared/validation";
export const folders = (e: Env) =>
	all<Folder>(
		e,
		"SELECT id,name,parent_id,version FROM folders WHERE owner_id=? ORDER BY name",
		owner(e),
	);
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
				"SELECT id FROM folders WHERE owner_id=? AND name=? AND ifnull(parent_id,0)=ifnull(?,0)",
				owner(e),
				name,
				parent,
			),
		]);
		parent = result[1].results[0].id;
	}
	return positive(parent);
}
export async function addFolder(e: Env, name: unknown, parent_id: unknown) {
	const label = str(name, 80);
	valid(label);
	const parent = parent_id == null ? null : positive(parent_id);
	const result = await sql(
		e,
		`WITH RECURSIVE path(id,parent_id) AS (
SELECT id,parent_id FROM folders WHERE owner_id=? AND id=? UNION SELECT f.id,f.parent_id FROM folders f JOIN path p ON p.parent_id=f.id)
INSERT OR IGNORE INTO folders(owner_id,name,parent_id) SELECT ?,?,? WHERE ? IS NULL OR (SELECT count(*) FROM path) BETWEEN 1 AND 11`,
		owner(e),
		parent,
		owner(e),
		label,
		parent,
		parent,
	).run();
	valid(result.meta.changes);
}
export async function reparent(
	e: Env,
	id: number,
	parent: number | null,
	version: unknown,
) {
	const result = await sql(
		e,
		`WITH RECURSIVE children(id,depth) AS (
SELECT ?,1 UNION ALL SELECT f.id,depth+1 FROM folders f JOIN children d ON f.parent_id=d.id),
path(id,parent_id) AS (SELECT id,parent_id FROM folders WHERE owner_id=? AND id=? UNION SELECT f.id,f.parent_id FROM folders f JOIN path p ON p.parent_id=f.id)
UPDATE OR IGNORE folders SET parent_id=?,version=version+1 WHERE owner_id=? AND id=? AND version=?
AND (? IS NULL OR (EXISTS(SELECT 1 FROM path) AND ? NOT IN (SELECT id FROM children)))
AND (SELECT count(*) FROM path)+(SELECT max(depth) FROM children)<=12`,
		id,
		owner(e),
		parent,
		parent,
		owner(e),
		id,
		positive(version),
		parent,
		parent,
	).run();
	valid(result.meta.changes);
}
