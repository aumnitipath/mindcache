import { background } from "./jobs/background";
import { Hono } from "hono";
import { webhook } from "./integrations/telegram/bot";
import { configured, type Env } from "./database/db";
import { Invalid } from "../shared/validation";
import { limited } from "./fetch";
import { drain } from "./jobs/queue";
import { telegram } from "./integrations/telegram/transport";
import { api } from "./routes";
import { shortcutRequest } from "./modules/shortcut/save";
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
		c.executionCtx.waitUntil(background("webhook-drain", () => drain(e)));
	return c.body(null, 204);
});
