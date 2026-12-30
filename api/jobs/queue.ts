import { type Env, type Job, owner, sql } from "../database/db";
import {
	Delivery,
	type SendBot,
	telegram,
} from "../integrations/telegram/transport";
import { aiJob } from "./ai";
import { exportJob } from "./export";
import { enrich } from "./metadata";
async function execute(e: Env, j: Job, send: SendBot) {
	if (j.kind === "metadata") return enrich(e, JSON.parse(j.payload).id);
	if (j.kind === "ai") return aiJob(e, j, send);
	if (j.kind === "export" || j.kind === "document")
		return exportJob(e, j, send);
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
