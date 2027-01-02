import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../api/index";
import { fixture } from "./db";
import { metadata, permitted, publicFetch } from "../api/fetch";
import { sql } from "../api/database/db";
import { parse } from "../api/url";
import { save } from "../api/modules/bookmarks/writes";
import { csv, backup } from "../api/modules/bookmarks/backup";
test("webhook secret, body cap, rollback and retry", async () => {
	const e = await fixture();
	const request = (body: string, secret = "fake") =>
		app.request(
			"/telegram/webhook",
			{
				method: "POST",
				body,
				headers: { "X-Telegram-Bot-Api-Secret-Token": secret },
			},
			e,
		);
	assert.equal((await request("{}", "wrong")).status, 403);
	assert.equal((await request("x".repeat(65537))).status, 400);
	await sql(
		e,
		"CREATE TRIGGER fail BEFORE INSERT ON jobs BEGIN SELECT RAISE(ABORT,'test'); END",
	).run();
	const p = parse({ text: "https://a.com =SUM()" });
	await assert.rejects(save(e, 11, p));
	await sql(e, "DROP TRIGGER fail").run();
	assert.ok((await save(e, 11, p))[0].added);
	assert.ok(csv((await backup(e)).items).includes("'=SUM"));
});
test("redirect validation, DNS, MIME and stream limits", async () => {
	for (const r of [
		new Response("", {
			status: 302,
			headers: { location: "http://localhost" },
		}),
		new Response("image"),
	]) {
		await assert.rejects(
			publicFetch("https://good.com", "good.com", {}, async (u) =>
				u.includes("dns-query")
					? Response.json({ Status: 0, Answer: [{ type: 1, data: "8.8.8.8" }] })
					: r,
			),
		);
	}
	assert.equal(
		metadata('<title>A</title><meta property="og:title" content="B">').title,
		"B",
	);
});

test("a long page is cut at the limit but a long feed is refused", async () => {
	const read = (type: string, kind: "html" | "feed") =>
		publicFetch(
			"https://good.com",
			"good.com",
			{},
			async (u) =>
				u.includes("dns-query")
					? Response.json({ Status: 0, Answer: [{ type: 1, data: "8.8.8.8" }] })
					: new Response("<title>ก</title>" + "a".repeat(200000), {
							headers: { "content-type": type },
						}),
			4000,
			kind,
		);
	const { text } = await read("text/html", "html");
	assert.equal(new TextEncoder().encode(text).length, 128 * 1024);
	assert.equal(metadata(text).title, "ก");
	await assert.rejects(read("text/xml", "feed"), /size/);
});

test("the wildcard opens public hosts and keeps every other fetch rule", () => {
	assert.equal(permitted("https://a.com/x", "*").hostname, "a.com");
	assert.throws(() => permitted("https://a.com/x", ""));
	assert.throws(() => permitted("https://a.com/x", "*.com"));
	for (const raw of [
		"http://a.com/",
		"https://localhost/",
		"https://10.0.0.1/",
		"https://db.internal/",
		"https://a.com:8443/",
		"https://a.com/?token=1",
		"https://a.com/reset/1",
	])
		assert.throws(() => permitted(raw, "*"), Error, raw);
});
