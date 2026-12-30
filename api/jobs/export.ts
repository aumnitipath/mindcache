import type { Job } from "../database/db";
import { type Env, job, sql } from "../database/db";
import type { SendBot } from "../integrations/telegram/transport";
import { backup, csv } from "../modules/bookmarks/backup";
export async function exportJob(e: Env, j: Job, send: SendBot) {
	const p = JSON.parse(j.payload);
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
}
