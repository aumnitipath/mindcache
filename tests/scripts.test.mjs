import assert from "node:assert/strict";
import test from "node:test";
import { manage } from "../scripts/bot.mjs";
import { smoke } from "../scripts/smoke.mjs";
const vars = {
	TELEGRAM_BOT_TOKEN: "100:fixture",
	PUBLIC_BASE_URL: "https://test.example",
	WEBHOOK_SECRET: "fixture",
	OWNER_TELEGRAM_ID: "123",
};
test("bot commands fail closed and keep pending", async () => {
	const calls = [];
	let url = "https://other.example/private";
	const fake = async (method, body) => {
		calls.push([method, body]);
		return method === "getMe"
			? { username: "fixturebot" }
			: method === "getWebhookInfo"
				? { url }
				: true;
	};
	for (const action of ["register", "owner"])
		await assert.rejects(
			manage(
				action,
				vars,
				fake,
				async () => "",
				async () => {},
			),
		);
	assert.equal(calls.length, 4);
	url = "";
	await manage(
		"register",
		vars,
		fake,
		async () => "",
		async () => {},
	);
	assert.equal(
		calls.find((x) => x[0] === "setWebhook")[1].drop_pending_updates,
		false,
	);
	await assert.rejects(manage("pause", vars, fake, async () => "no"));
	assert.ok(!calls.some((x) => x[0] === "deleteWebhook"));
});
test("smoke sends no secret", async () => {
	const paths = [];
	await smoke(vars.PUBLIC_BASE_URL, async (url, init) => {
		assert.ok(!init.headers);
		paths.push(new URL(url).pathname);
		return url.endsWith("healthz")
			? Response.json({ ok: true })
			: url.endsWith("/app/")
				? new Response("<title>MindCache</title>")
				: new Response("", { status: 403 });
	});
	assert.equal(paths.length, 4);
});
