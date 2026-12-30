import type { Job } from "../database/db";
import type { Env } from "../database/db";
import { button, type SendBot } from "../integrations/telegram/transport";
import { activeSuggestion, suggest } from "../modules/ai/ai";
export async function aiJob(e: Env, j: Job, send: SendBot) {
	const p = JSON.parse(j.payload);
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
	const { result, ref } = preview;
	if (!(await activeSuggestion(e, ref))) return;
	return send(
		"คำแนะนำจากข้อมูลหน้าเว็บ #" +
			p.id +
			"\n" +
			result.category +
			" · " +
			result.tags.join(" ") +
			"\n" +
			result.summary_th,
		[[button("ยอมรับ", "accept:" + ref), button("ทิ้ง", "reject:" + ref)]],
	);
}
