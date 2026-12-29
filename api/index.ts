import { Hono } from "hono";
import { cron } from "./automation";
import { webhook } from "./bot";
import { configured, type Env } from "./db";
import { Invalid } from "../shared/validation";
import { limited } from "./fetch";
import { drain } from "./jobs";
import { telegram } from "./telegram";
import { api } from "./routes";
import { shortcutRequest } from "./shortcut";
export const app = new Hono<{ Bindings: Env }>();
app.onError((err, c) =>
	c.json({ error: "ทำรายการไม่สำเร็จ" }, err instanceof Invalid ? 409 : 500),
);
// Native Shortcuts have no browser Origin. Only this exact POST uses the save-only token.
app.post("/api/shortcut/save", (c) => shortcutRequest(c.env, c.req.raw));
app.route("/api", api);
app.get("/healthz", (c) => c.json({ ok: true }));
app.post("/telegram/webhook", async (c) => {
	const e = c.env;
	if (
		!configured(e) ||
		c.req.header("X-Telegram-Bot-Api-Secret-Token") !== e.WEBHOOK_SECRET
	)
		return c.body(null, 403);
	let data: Parameters<typeof webhook>[1];
	try {
		data = JSON.parse(await limited(c.req.raw.body, 65536));
	} catch {
		return c.body(null, 400);
	}
	if (await webhook(e, data, telegram(e)))
		c.executionCtx.waitUntil(drain(e).catch(() => {}));
	return c.body(null, 204);
});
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
