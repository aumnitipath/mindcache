import { queueAI } from "../modules/ai/ai";
import { get } from "../modules/bookmarks/queries";
import { metadata, publicFetch } from "../fetch";
import { rule } from "../url";
import { type Env, owner, sql } from "../database/db";
export async function enrich(
	e: Env,
	id: number,
	fetchPage: (
		url: string,
		allow: string,
	) => Promise<{ text?: string } | null> = publicFetch,
) {
	const b = await get(e, id);
	if (e.LOCAL_ONLY || b.deleted_at || !e.FETCH_ALLOWLIST) return;
	const response = await fetchPage(b.original_url, e.FETCH_ALLOWLIST).catch(
		() => null,
	);
	if (!response?.text) return;
	const { title, description } = metadata(response.text);
	if (!title) return;
	const folder = rule(b.original_url, title);
	const o = owner(e);
	// A move or trash action during the fetch must not leave an empty rule folder.
	const [, updated] = await e.DB.batch([
		sql(
			e,
			`INSERT OR IGNORE INTO folders(owner_id,name,parent_id)
SELECT ?,?,NULL FROM bookmarks WHERE id=? AND owner_id=? AND deleted_at IS NULL AND folder_locked=0`,
			o,
			folder,
			id,
			o,
		),
		sql(
			e,
			`UPDATE bookmarks SET version=version+iif(title_locked=0 OR folder_locked=0,1,0),
public_title=?,description=?,title=iif(title_locked=0,?,title),
folder_id=iif(folder_locked=0,(SELECT id FROM folders WHERE owner_id=? AND ifnull(parent_id,0)=0 AND name=?),folder_id)
WHERE id=? AND owner_id=? AND deleted_at IS NULL`,
			title,
			description,
			title,
			o,
			folder,
			id,
			o,
		),
	]);
	if (updated.meta.changes) await queueAI(e, "auto:" + id, id, true);
}
