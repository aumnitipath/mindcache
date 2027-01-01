import { background } from "./jobs/background";
import { cleanupExports } from "./modules/bookmarks/export";
import { app } from "./app";
import { configured, type Env, owner, sql } from "./database/db";
import { cron } from "./modules/automation/automation";
import { drain } from "./jobs/queue";
import { telegram } from "./integrations/telegram/transport";
export { app };
export default {
	fetch: app.fetch,
	async scheduled(_controller: ScheduledController, e: Env) {
		if (configured(e)) {
			const now = Date.now();
			const cleaned = await background("cleanup", () =>
				e.DB.batch([
					e.DB.prepare("DELETE FROM bot_contexts WHERE expires<=?").bind(now),
					e.DB.prepare("DELETE FROM sessions WHERE expires<=?").bind(now),
					e.DB.prepare("DELETE FROM previews WHERE expires<=?").bind(now),
					// V1 documents have no dependent job to report unknown delivery.
					// Queue one notice for the owner in the same transaction as expiry.
					sql(
						e,
						`INSERT OR IGNORE INTO jobs(job_key,owner_id,kind,payload,due)
					SELECT 'expired:'||job_key,owner_id,'export_notice','{}',? FROM jobs
					WHERE owner_id=? AND state='sending' AND lease<=? AND kind='document'
					AND json_extract(payload,'$.run') IS NULL LIMIT 1`,
						now,
						owner(e),
						now,
					),
					sql(
						e,
						"UPDATE jobs SET state='unknown' WHERE owner_id=? AND state='sending' AND lease<=?",
						owner(e),
						now,
					),
				]),
			);
			// Keep lease cleanup ahead of claims, but always give the queue its turn.
			const expired = await background("exports", () => cleanupExports(e));
			const automated = await background("cron", () => cron(e));
			const drained = await background("drain", () =>
				drain(e, telegram(e), Date.now(), 1),
			);
			if (!cleaned || !expired || !automated || !drained)
				throw Error("scheduled task failed");
		}
	},
};
