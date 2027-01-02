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
	return !!updated.meta.changes;
}
// Remember which Telegram card shows a bookmark whose page is still unread.
export function trackCard(e: Env, id: number, message: number) {
	return sql(
		e,
		`UPDATE jobs SET payload=json_set(payload,'$.message',?)
WHERE owner_id=? AND state='pending' AND kind='metadata' AND json_extract(payload,'$.id')=?`,
		message,
		owner(e),
		id,
	).run();
}
// Older links were saved while page reading was off. Spread them one per cron
// tick, so links saved in the meantime and other jobs still run first.
export async function describeAll(e: Env, update: number, now = Date.now()) {
	if (e.LOCAL_ONLY || !e.FETCH_ALLOWLIST)
		return "ยังไม่ได้เปิดการอ่านหน้าเว็บ ตั้งค่า FETCH_ALLOWLIST ก่อน";
	const { meta } = await sql(
		e,
		`INSERT OR IGNORE INTO jobs(job_key,owner_id,kind,payload,due)
SELECT 'describe:'||?||':'||id,owner_id,'metadata',json_object('id',id),?+300000*(row_number() OVER (ORDER BY id DESC)-1)
FROM bookmarks b WHERE owner_id=? AND deleted_at IS NULL AND original_url<>'' AND public_title IS NULL
AND NOT EXISTS(SELECT 1 FROM jobs j WHERE j.owner_id=b.owner_id AND j.state='pending' AND j.kind='metadata' AND json_extract(j.payload,'$.id')=b.id)
ORDER BY id DESC LIMIT 100`,
		update,
		now,
		owner(e),
	).run();
	return meta.changes
		? `กำลังหาคำอธิบายให้ ${meta.changes} ลิงก์ ทำทีละลิงก์ทุก 5 นาที บางเว็บอาจไม่ให้อ่าน`
		: "ไม่มีลิงก์ที่ต้องหาคำอธิบายเพิ่ม";
}
