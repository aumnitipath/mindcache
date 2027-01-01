import test from "node:test";
import assert from "node:assert/strict";
import { fixture, migrate, migrations } from "./db";
import { webhook } from "../api/integrations/telegram/bot";
import { type Env, hash, sql } from "../api/database/db";
import { app } from "../api/index";
import { backup } from "../api/modules/bookmarks/backup";
import { get, list } from "../api/modules/bookmarks/queries";
import { merge } from "../api/modules/bookmarks/writes";
import { readImport } from "../web/features/settings/import";
import { drain } from "../api/jobs/queue";
import { aiCommand } from "../api/modules/ai/ai";
import { signed } from "./signed";

async function command(
	e: Env,
	update_id: number,
	text: string,
	from = 123,
	type = "private",
) {
	const replies: string[] = [];
	await webhook(
		e,
		{
			update_id,
			message: { text, chat: { id: 123, type }, from: { id: from } },
		},
		async (reply) => {
			replies.push(reply);
		},
	);
	return replies.join("\n");
}
async function issue(e: Env, id = 1) {
	const reply = await command(e, id, "/shortcut_token");
	const token = reply.match(/mcsc_[a-f0-9]{64}/)?.[0];
	assert.ok(token, "expected a new Shortcut token in the private chat");
	assert.match(reply, /ห้ามแชร์/);
	return token;
}
test("owner-only token creation, single display, replay, rotation and revocation", async () => {
	const e = await fixture();
	assert.equal(await command(e, 1, "/shortcut_token", 321), "");
	assert.equal(await command(e, 1, "/shortcut_token", 123, "group"), "");
	const first = await issue(e);
	assert.equal(await command(e, 1, "/shortcut_token"), "");
	const help = await command(e, 2, "/shortcut");
	assert.match(help, /\/api\/shortcut\/save/);
	assert.ok(!help.includes(first));
	const row = await sql(e, "SELECT * FROM shortcut_tokens").first();
	assert.ok(row && !JSON.stringify(row).includes(first));
	assert.equal(row.token_hash, await hash(first));
	assert.equal(row.user_id, "123");
	assert.equal(row.scope, "shortcut:save");
	assert.equal(row.last_used_at, null);
	assert.equal(Number(row.expires_at) - Number(row.created_at), 90 * 86400000);
	const second = await issue(e, 3);
	assert.ok(first !== second);
	const active = () =>
		sql(
			e,
			"SELECT token_hash FROM shortcut_tokens WHERE revoked_at IS NULL",
		).all();
	assert.deepEqual((await active()).results, [
		{ token_hash: await hash(second) },
	]);
	assert.equal(await command(e, 4, "/shortcut_revoke", 456), "");
	assert.equal((await active()).results.length, 1);
	assert.ok(!(await command(e, 4, "/shortcut_revoke")).includes(second));
	assert.deepEqual((await active()).results, []);
});

const input = (content: unknown) => ({ source: "ios_shortcut", content });
const post = (
	e: Env,
	token: string,
	body: unknown,
	headers: Record<string, string> = {},
) =>
	app.request(
		e.PUBLIC_BASE_URL + "/api/shortcut/save",
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				...(token ? { Authorization: "Bearer " + token } : {}),
				...headers,
			},
			body: typeof body === "string" ? body : JSON.stringify(body),
		},
		e,
	);
async function result(r: Response) {
	assert.equal(r.status, 200);
	assert.equal(r.headers.get("cache-control"), "no-store");
	const data = (await r.json()) as {
		success: boolean;
		message: string;
		data: { id: string; type: string; status: string };
	};
	assert.equal(data.success, true);
	assert.equal(typeof data.data.id, "string");
	return data;
}
test("Shortcut shares the Telegram canonical key, queues metadata once and preserves mixed Thai", async () => {
	const e = await fixture(),
		token = await issue(e);
	const url = "https://www.facebook.com/share/p/test/?mibextid=abc";
	e.FETCH_ALLOWLIST = "example.org";
	const text = "อ่านคืนนี้ 🍋\n" + url + " #ไทย";
	const results = await Promise.all(
		[post(e, token, input(text)), post(e, token, input(text))].map(async (r) =>
			result(await r),
		),
	);
	assert.deepEqual(results.map((r) => r.data.status).sort(), [
		"already_saved",
		"saved",
	]);
	assert.equal(results[0].data.id, results[1].data.id);
	assert.equal(results[0].data.type, "url");
	assert.equal(
		results.find((r) => r.data.status === "saved")?.message,
		"Saved to MindCache",
	);
	const [b] = await list(e, {});
	assert.equal(b.original_url, url);
	assert.equal(b.note, "อ่านคืนนี้ 🍋");
	assert.deepEqual(b.tags, ["ไทย"]);
	assert.equal(b.capture_source, "ios_shortcut");
	assert.equal(b.original_content, text);
	assert.match(await command(e, 2, url), /^มีอยู่แล้ว/);
	assert.equal((await list(e, {})).length, 1);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM jobs WHERE kind='metadata'").first(
			"n",
		),
		1,
	);
	assert.ok(
		await sql(e, "SELECT last_used_at FROM shortcut_tokens").first(
			"last_used_at",
		),
	);
	await drain(e, async () => assert.fail());
	assert.equal(await sql(e, "SELECT count(*) n FROM ai_usage").first("n"), 0);
	await command(e, 3, "https://example.org/page?utm_source=tg");
	const duplicate = await result(
		await post(e, token, input("https://example.org/page")),
	);
	assert.equal(duplicate.data.status, "already_saved");
});
test("plain text and multiline Thai Unicode round-trip through search, bot and Mini App backup", async () => {
	const e = await fixture(),
		token = await issue(e);
	for (const content of ["plain text", "สวัสดี 🍋\nบรรทัดสอง\n#ภาษาไทย"]) {
		const { data } = await result(await post(e, token, input(content)));
		assert.equal(data.type, "text");
		assert.equal(data.status, "saved");
		assert.equal(
			(await result(await post(e, token, input(content)))).data.status,
			"already_saved",
		);
		const item = await get(e, Number(data.id));
		assert.equal(item.original_url, "");
		assert.equal(item.original_content, content);
		assert.equal(item.note, content);
	}
	assert.equal((await list(e, { q: "บรรทัดสอง" })).length, 1);
	assert.equal(await sql(e, "SELECT count(*) n FROM jobs").first("n"), 0);
	assert.match(await command(e, 2, "/list"), /บุ๊กมาร์ก/);
	const data = readImport(JSON.stringify(await backup(e)));
	assert.equal(data.invalid, 0);
	const dest = await fixture();
	assert.equal(await merge(dest, data.items, true), 2);
	assert.equal(
		(await list(dest, {})).find((b) => b.note.startsWith("สวัสดี"))
			?.original_content,
		"สวัสดี 🍋\nบรรทัดสอง\n#ภาษาไทย",
	);
	assert.equal(await merge(dest, data.items, false), 0);
});
test("Shortcut accepts social links, signed URLs and short links without expansion", async () => {
	const e = await fixture(),
		token = await issue(e);
	for (const url of [
		"https://youtu.be/a?t=5",
		"https://www.tiktok.com/@test/video/123",
		"https://www.instagram.com/reel/A/?igsh=b",
		"https://example.org/page?a=1&a=2&sig=x#view",
		"https://example.org/foo!",
	]) {
		const { data } = await result(await post(e, token, input(url)));
		assert.equal((await get(e, Number(data.id))).original_url, url);
	}
});
test("isolates authorization from Mini App, Telegram and foreign owners", async () => {
	const e = await fixture(),
		token = await issue(e);
	const session = await app.request(
		e.PUBLIC_BASE_URL + "/api/session",
		{ method: "POST", headers: { origin: e.PUBLIC_BASE_URL }, body: signed() },
		e,
	);
	const bearer = ((await session.json()) as { token: string }).token;
	for (const bad of [
		"",
		e.TELEGRAM_BOT_TOKEN,
		bearer,
		"mcsc_" + "0".repeat(64),
	]) {
		assert.equal((await post(e, bad, input("x"))).status, 401);
	}
	const read = await app.request(
		e.PUBLIC_BASE_URL + "/api/bookmarks",
		{ headers: { Authorization: "Bearer " + token } },
		e,
	);
	assert.equal(read.status, 401);
	assert.equal(
		(await post({ ...e, OWNER_TELEGRAM_ID: "456" }, token, input("x"))).status,
		401,
	);
	assert.equal(
		(await post(e, token, { ...input("x"), user_id: "456" })).status,
		400,
	);
	assert.equal(
		(await post(e, token, input("x"), { Origin: "https://evil.example" }))
			.status,
		403,
	);
	await sql(e, "UPDATE shortcut_tokens SET expires_at=0").run();
	assert.equal((await post(e, token, input("x"))).status, 401);
	const old = await issue(e, 2);
	const next = await issue(e, 3);
	assert.equal((await post(e, old, input("x"))).status, 401);
	await command(e, 4, "/shortcut_revoke");
	assert.equal((await post(e, next, input("x"))).status, 401);
	assert.equal((await list(e, {})).length, 0);
});
test("validates body, size, source and secrets before writing and returns safe JSON", async () => {
	const e = await fixture(),
		token = await issue(e);
	for (const body of [
		"{",
		null,
		[],
		{},
		input(4),
		input(" \n "),
		{ content: "abc", source: "bot" },
		input("https://user:pass@example.com"),
		input(token),
		input("x".repeat(4097)),
	]) {
		const r = await post(e, token, body);
		assert.equal(r.status, 400);
		const raw = await r.text();
		assert.equal(JSON.parse(raw).success, false);
		assert.ok(!raw.includes(token));
	}
	assert.equal((await post(e, token, input("ก".repeat(6000)))).status, 413);
	assert.equal(
		(await post(e, token, input("x"), { "Content-Type": "text/plain" })).status,
		415,
	);
	assert.equal((await list(e, {})).length, 0);
});
test("atomic rate limit and window reset", async () => {
	const e = await fixture(),
		token = await issue(e);
	await sql(
		e,
		"UPDATE shortcut_tokens SET attempts=19,window_start=?",
		Date.now(),
	).run();
	const pair = await Promise.all(
		["a", "b"].map((x) => post(e, token, input(x))),
	);
	assert.deepEqual(pair.map((r) => r.status).sort(), [200, 429]);
	assert.ok(pair.find((r) => r.status === 429)?.headers.has("Retry-After"));
	assert.equal((await list(e, {})).length, 1);
	await sql(e, "UPDATE shortcut_tokens SET window_start=0").run();
	assert.equal((await post(e, token, input("c"))).status, 200);
});
test("D1 error rolls back the bookmark and returns no false success", async () => {
	const e = await fixture(),
		token = await issue(e);
	await sql(
		e,
		"CREATE TRIGGER fail BEFORE UPDATE OF capture_source ON bookmarks BEGIN SELECT RAISE(ABORT,'internal'); END",
	).run();
	const r = await post(e, token, input("https://example.com"));
	assert.equal(r.status, 503);
	const raw = await r.text();
	assert.equal(JSON.parse(raw).success, false);
	assert.doesNotMatch(raw, /internal|example.com/);
	assert.equal((await list(e, {})).length, 0);
	await sql(e, "DROP TRIGGER fail").run();
	assert.equal(
		(await result(await post(e, token, input("https://example.com")))).data
			.status,
		"saved",
	);
});
test("native IP limit refuses requests without consuming a token", async () => {
	const e = await fixture(),
		token = await issue(e);
	e.SHORTCUT_LIMITER = { limit: async () => ({ success: false }) };
	const r = await post(e, token, input("x"));
	assert.equal(r.status, 429);
	assert.equal(
		await sql(e, "SELECT attempts FROM shortcut_tokens").first("attempts"),
		0,
	);
});
test("queued metadata + failing AI preserve the original without leaking notes", async (t) => {
	const e = await fixture(),
		token = await issue(e);
	let calls = 0,
		modelInput = "";
	Object.assign(e, {
		FETCH_ALLOWLIST: "good.com",
		AI_LIVE: "true",
		AI_PROVIDER: "cloudflare",
		AI_MODEL: "@cf/aisingapore/gemma-sea-lion-v4-27b-it",
		AI_DAILY_CALLS: "2",
		AI: {
			run: async (_model: string, params: unknown) => {
				calls++;
				modelInput = JSON.stringify(params);
				throw Error("simulated timeout");
			},
		},
	});
	await aiCommand(e, "on");
	await aiCommand(e, "auto on");
	const content = "https://good.com/demo\nความลับส่วนตัว";
	const { data } = await result(await post(e, token, input(content)));
	assert.equal(calls, 0);
	const original = globalThis.fetch;
	t.mock.method(
		globalThis,
		"fetch",
		async (target: RequestInfo | URL, init?: RequestInit) => {
			const u = String(target);
			if (u.startsWith("https://cloudflare-dns.com/dns-query"))
				return Response.json({
					Status: 0,
					Answer: [{ type: 1, data: "8.8.8.8" }],
				});
			if (u === "https://good.com/demo")
				return new Response("<title>Public page</title>", {
					headers: { "Content-Type": "text/html" },
				});
			if (u.startsWith("http://127.0.0.1")) return original(target, init);
			throw Error("Unexpected request");
		},
	);
	await drain(e, async () => {}, Date.now() + 10000, 3);
	assert.equal(calls, 1);
	assert.doesNotMatch(modelInput, /ความลับส่วนตัว|good\.com/);
	const row = await get(e, Number(data.id));
	assert.equal(row.original_content, content);
	assert.equal(row.note, "ความลับส่วนตัว");
	assert.equal(row.capture_source, "ios_shortcut");
	assert.equal(row.title, "Public page");
});
test("upgrade from 0003 keeps existing links and the off switch keeps reading and revoke available", async () => {
	const e = await fixture(3);
	await command(e, 1, "https://existing.com/page #ไทย");
	await migrate(e.DB, migrations.slice(3));
	const token = await issue(e, 2);
	await result(await post(e, token, input("ทดสอบ")));
	const disabled = { ...e, SHORTCUT_DISABLED: "true" };
	assert.equal((await post(disabled, token, input("new"))).status, 503);
	assert.doesNotMatch(await command(disabled, 3, "/shortcut_token"), /mcsc_/);
	const items = await list(disabled, { q: "existing" });
	assert.equal(items.length, 1);
	assert.deepEqual(items[0].tags, ["ไทย"]);
	assert.equal((await list(disabled, {})).length, 2);
	await command(disabled, 4, "/shortcut_revoke");
	assert.equal(
		await sql(
			e,
			"SELECT count(*) n FROM shortcut_tokens WHERE revoked_at IS NULL",
		).first("n"),
		0,
	);
});
test("incomplete Worker configuration cannot accept shortcut saves", async () => {
	const e = await fixture(),
		token = await issue(e);
	assert.equal(
		(await post({ ...e, WEBHOOK_SECRET: "" }, token, input("x"))).status,
		503,
	);
});
test("multiple links reuse the Telegram five-link limit without partial writes", async () => {
	const e = await fixture(),
		token = await issue(e);
	const urls = Array.from({ length: 6 }, (_, i) => "https://example.org/" + i);
	urls[1] = "https://github.com/test";
	assert.equal((await post(e, token, input(urls.join("\n")))).status, 400);
	assert.equal((await list(e, {})).length, 0);
	const r = await post(e, token, input(urls.slice(0, 5).join("\n")));
	assert.equal(r.status, 200);
	const { items } = (await r.json()) as { items: unknown[] };
	assert.equal(items.length, 5);
	assert.equal((await list(e, {})).length, 5);
});
test("revoking during an upload blocks the pending save", async () => {
	const e = await fixture(),
		token = await issue(e);
	const stream = new ReadableStream<Uint8Array>(
		{
			async pull(controller) {
				await command(e, 2, "/shortcut_revoke");
				controller.enqueue(
					new TextEncoder().encode(JSON.stringify(input("pending #secret"))),
				);
				controller.close();
			},
		},
		{ highWaterMark: 0 },
	);
	const r = await app.request(
		e.PUBLIC_BASE_URL + "/api/shortcut/save",
		{
			method: "POST",
			headers: {
				Authorization: "Bearer " + token,
				"Content-Type": "application/json",
			},
			body: stream,
			duplex: "half",
		} as RequestInit,
		e,
	);
	assert.equal(r.status, 401);
	assert.equal((await list(e, {})).length, 0);
	assert.equal(await sql(e, "SELECT count(*) n FROM folders").first("n"), 0);
});
test("distinct prose for an existing link is retained without changing the old note", async () => {
	const e = await fixture(),
		token = await issue(e);
	await command(e, 2, "https://example.org/page?utm_source=tg ต้นฉบับ");
	const content = "  https://example.org/page\nบันทึกใหม่  \n";
	const added = await result(await post(e, token, input(content)));
	assert.equal(added.data.status, "saved");
	assert.equal(added.data.type, "text");
	assert.equal((await get(e, Number(added.data.id))).original_content, content);
	const again = await result(await post(e, token, input(content)));
	assert.equal(again.data.status, "already_saved");
	assert.equal(again.data.id, added.data.id);
	const rows = await list(e, {});
	assert.equal(rows.length, 2);
	assert.equal(rows.find((r) => r.original_url)?.note, "ต้นฉบับ");
});
test("disabled metadata does not fill the Shortcut job queue", async () => {
	const e = await fixture(),
		token = await issue(e);
	await result(await post(e, token, input("https://example.com/1")));
	await result(
		await post(
			{ ...e, LOCAL_ONLY: "true", FETCH_ALLOWLIST: "example.com" },
			token,
			input("https://example.com/2"),
		),
	);
	assert.equal(await sql(e, "SELECT count(*) n FROM jobs").first("n"), 0);
});
