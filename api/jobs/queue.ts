import { type Env, type Job, maxJobAttempts, owner, sql } from "../database/db";
import { Invalid } from "../../shared/validation";
import {
	Delivery,
	type SendBot,
	telegram,
} from "../integrations/telegram/transport";
import { aiJob } from "./ai";
import { abandonExport, exportJob } from "./export";
import { enrich } from "./metadata";
import { show } from "../integrations/telegram/bot";
import { get } from "../modules/bookmarks/queries";
async function execute(e: Env, j: Job, send: SendBot) {
	// A failed last attempt is closed below. Claiming it again means the Worker
	// stopped before recording a result, so close it without running it again.
	if (j.attempts > maxJobAttempts) {
		await abandonExport(e, j);
		throw new Invalid();
	}
	if (j.kind === "metadata") {
		const { id, message } = JSON.parse(j.payload);
		if (!(await enrich(e, id)) || !message) return;
		// The page is already stored. A card that cannot be edited must not repeat it.
		await show(e, send, await get(e, id), "บันทึกแล้ว", {
			messageId: message,
		}).catch(() => {});
		return;
	}
	if (j.kind === "ai") return aiJob(e, j, send);
	if (
		j.kind === "export_notice" ||
		j.kind === "export" ||
		j.kind === "document"
	)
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
			`UPDATE jobs SET worker=?,lease=?,attempts=attempts+1 WHERE job_key=(
SELECT j.job_key FROM jobs j WHERE j.owner_id=? AND j.state='pending' AND j.due<=? AND j.lease<=?
AND (j.kind!='export' OR NOT EXISTS (
 SELECT 1 FROM jobs d WHERE d.owner_id=j.owner_id AND d.state IN ('pending','sending')
 AND d.job_key IN (SELECT value FROM json_each(j.payload,'$.waitFor'))
))
ORDER BY j.due,j.rowid LIMIT 1) RETURNING *`,
			worker,
			now + 120000,
			owner(e),
			now,
			now,
		).first<Job>();
		if (!j) return;
		let state = "done",
			// Jobs from before the attempt limit can have counts that overflow.
			delay = 60000 * 2 ** Math.min(j.attempts, 2 * maxJobAttempts);
		try {
			await execute(e, j, send);
		} catch (err) {
			if (err instanceof Delivery && err.message.startsWith("retry:")) {
				delay = Math.max(delay, Number(err.message.split(":")[1]) * 1000);
				state = j.attempts < maxJobAttempts ? "pending" : "failed";
			} else if (err instanceof Delivery)
				state = err.message === "unknown" ? "unknown" : "failed";
			else
				state =
					err instanceof Invalid ||
					j.attempts === maxJobAttempts ||
					// Closing a stopped job gets its own attempts, so the owner is told.
					j.attempts >= 2 * maxJobAttempts ||
					j.kind === "ai"
						? "failed"
						: "pending";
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
