import { suggest, queueAI } from "./ai";
import { backup, csv, ensureFolder, get } from "./bookmarks";

import { type Env, job, owner, sql } from "./db";
import { metadata, publicFetch } from "./fetch";
import { button, Delivery, type SendBot, telegram } from "./telegram";
import { rule } from "./url";
type Job = {
	worker: string;
	job_key: string;
	kind: string;
	payload: string;
	attempts: number;
};
async function enrich(e: Env, id: number) {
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
async function execute(e: Env, j: Job, send: SendBot) {
	const p = JSON.parse(j.payload);
	if (j.kind === "metadata") return enrich(e, p.id);
	if (j.kind === "export") {
		const data = await backup(e, p.after);
		const parts = ["json", "csv"].map((ext) =>
			job(e, j.job_key + "." + ext, "document", { ...p, ext }),
		);
		if (data.next)
			parts.push(
				job(e, j.job_key.split("/")[0] + "/" + data.next, "export", {
					part: p.part + 1,
					after: data.next,
				}),
			);
		await e.DB.batch(parts);
		return;
	}
	if (j.kind === "document") {
		const data = await backup(e, p.after);
		const file = "mindcache-" + p.part + "." + p.ext;
		const claim = await sql(
			e,
			"UPDATE jobs SET state='sending' WHERE job_key=? AND worker=? AND state='pending'",
			j.job_key,
			j.worker,
		).run();
		if (claim.meta.changes)
			await send(
				p.ext === "json" ? JSON.stringify(data) : csv(data.items),
				undefined,
				undefined,
				file,
			);
		return;
	}
	if (j.kind === "ai") {
		const preview = await suggest(
			e,
			p.id,
			j.job_key,
			p.auto,
			Date.now(),
			undefined,
			p,
		);
		if (!preview) {
			if (!p.auto) await send("ใช้กฎเดิม ดูเหตุผลที่ /ai status");
			return;
		}
		const { result, version } = preview,
			key = ":" + p.id + ":" + version;
		return send(
			"คำแนะนำจากข้อมูลหน้าเว็บ #" +
				p.id +
				"\n" +
				result.category +
				" · " +
				result.tags.join(" ") +
				"\n" +
				result.summary_th,
			[[button("ยอมรับ", "accept" + key), button("ทิ้ง", "reject" + key)]],
		);
	}
}
export async function drain(
	e: Env,
	send = telegram(e),
	now = Date.now(),
	limit = 3,
) {
	for (let n = 0; n < limit; n++) {
		const worker = crypto.randomUUID();
		const j = await sql(
			e,
			`UPDATE jobs SET worker=?,lease=?,attempts=attempts+1 WHERE job_key=(SELECT job_key FROM jobs WHERE owner_id=? AND state='pending' AND due<=? AND lease<=? ORDER BY due,rowid LIMIT 1) RETURNING *`,
			worker,
			now + 120000,
			owner(e),
			now,
			now,
		).first<Job>();
		if (!j) return;
		let state = "done",
			delay = 60000 * 2 ** j.attempts;
		try {
			await execute(e, j, send);
		} catch (err) {
			if (err instanceof Delivery && err.message.startsWith("retry:")) {
				delay = Math.max(delay, Number(err.message.split(":")[1]) * 1000);
				state = j.attempts < 3 ? "pending" : "failed";
			} else if (err instanceof Delivery)
				state = err.message === "unknown" ? "unknown" : "failed";
			else state = j.attempts >= 3 || j.kind === "ai" ? "failed" : "pending";
		}
		await sql(
			e,
			"UPDATE jobs SET state=?,due=?,lease=0 WHERE job_key=? AND worker=? AND state IN ('pending','sending')",
			state,
			now + delay,
			j.job_key,
			worker,
		).run();
	}
}
