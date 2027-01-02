import type { Folder } from "../../../shared/bookmarks";
import { all, type Env, owner, sql } from "../../database/db";
import { positive, valid, str } from "../../../shared/validation";
export const folders = (e: Env) =>
	all<Folder>(
		e,
		"SELECT id,name,parent_id,version FROM folders WHERE owner_id=? ORDER BY name",
		owner(e),
	);
// A hashtag cannot contain a space, so #fm_2027 also matches "FM 2027".
// The first matching tag wins, and top-level folders win over nested ones.
export const folderByTag = (e: Env, tags: string[]) =>
	sql(
		e,
		`SELECT f.id FROM json_each(?) t JOIN folders f ON f.owner_id=? AND replace(f.name,' ','_')=t.value COLLATE NOCASE
ORDER BY t.key,f.parent_id IS NOT NULL,f.id LIMIT 1`,
		JSON.stringify(tags),
		owner(e),
	).first<number>("id");
// Folders that received a bookmark most recently come first.
export const recentFolders = (e: Env, except: number) =>
	all<Pick<Folder, "id" | "name">>(
		e,
		`SELECT f.id,f.name FROM folders f WHERE f.owner_id=? AND f.id<>?
ORDER BY (SELECT b.id FROM bookmarks b WHERE b.owner_id=f.owner_id AND b.folder_id=f.id ORDER BY b.id DESC LIMIT 1) DESC,f.name LIMIT 6`,
		owner(e),
		except,
	);
// Quick choices on a Telegram card. Sent buttons store the position, so only
// append to this list and never reorder it.
export const quickFolders = [
	["💪", "สุขภาพ"],
	["🚗", "รถ"],
	["📚", "ความรู้"],
	["🛠", "Skill"],
	["🤖", "AI"],
	["💰", "การเงิน"],
	["💼", "งาน"],
	["🍜", "อาหาร"],
	["✈️", "ท่องเที่ยว"],
	["🎬", "บันเทิง"],
	["🛒", "ช้อปปิ้ง"],
	["📰", "ข่าว"],
] as const;
export async function quickFolder(e: Env, position: number) {
	const choice = quickFolders[position - 1];
	valid(choice);
	const name = choice[1];
	return (await folderByTag(e, [name])) ?? ensureFolder(e, [name]);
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
