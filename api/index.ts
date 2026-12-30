import { app } from "./app";
import { configured, type Env } from "./database/db";
import { cron } from "./modules/automation/automation";
import { drain } from "./jobs/queue";
import { telegram } from "./integrations/telegram/transport";
export { app };
export default {
	fetch: app.fetch,
	async scheduled(_controller: ScheduledController, e: Env) {
		if (configured(e)) {
			await e.DB.batch([
				e.DB.prepare("DELETE FROM sessions WHERE expires<=?").bind(Date.now()),
				e.DB.prepare("DELETE FROM previews WHERE expires<=?").bind(Date.now()),
				e.DB.prepare(
					"UPDATE jobs SET state='unknown' WHERE state='sending' AND lease<=?",
				).bind(Date.now()),
			]);
			await cron(e);
			await drain(e, telegram(e), Date.now(), 1);
		}
	},
};
