import { queueAI } from "../modules/ai/ai";
import { get } from "../modules/bookmarks/queries";
import { ensureFolder } from "../modules/folders/tree";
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
	const folder = await ensureFolder(e, [rule(b.original_url, title)]);
	await sql(
		e,
		`UPDATE bookmarks SET version=version+iif(title_locked=0 OR folder_locked=0,1,0),public_title=?,description=?,title=iif(title_locked=0,?,title),
folder_id=iif(folder_locked=0,?,folder_id) WHERE id=? AND owner_id=? AND deleted_at IS NULL`,
		title,
		description,
		title,
		folder,
		id,
		owner(e),
	).run();
	await queueAI(e, "auto:" + id, id, true);
}
