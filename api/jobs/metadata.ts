import { queueAI } from "../modules/ai/ai";
import { get } from "../modules/bookmarks/queries";
import { ensureFolder } from "../modules/folders/tree";
import { metadata, publicFetch } from "../fetch";
import { rule } from "../url";
import { type Env, owner, sql } from "../database/db";
export async function enrich(e: Env, id: number) {
	const b = await get(e, id);
	if (e.LOCAL_ONLY || b.deleted_at || !e.FETCH_ALLOWLIST) return;
	const response = await publicFetch(b.original_url, e.FETCH_ALLOWLIST).catch(
		() => null,
	);
	if (!response?.text) return;
	const { title, description } = metadata(response.text);
	if (!title) return;
	const folder = await ensureFolder(e, [rule(b.original_url, title)]);
	await sql(
		e,
		`UPDATE bookmarks SET version=version+iif(source='rule',1,0),public_title=?,description=?,title=iif(source='rule',?,title),
folder_id=iif(source='rule',?,folder_id) WHERE id=? AND owner_id=? AND deleted_at IS NULL`,
		title,
		description,
		title,
		folder,
		id,
		owner(e),
	).run();
	await queueAI(e, "auto:" + id, id, true);
}
