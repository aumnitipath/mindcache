import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./db";
import { aiCommand, suggest, accept, queueAI } from "../api/modules/ai/ai";
import { get } from "../api/modules/bookmarks/queries";

import { edit, save } from "../api/modules/bookmarks/writes";
import { settings, sql } from "../api/database/db";
import { webhook } from "../api/integrations/telegram/bot";
import { drain } from "../api/jobs/queue";
import type { Button } from "../api/integrations/telegram/transport";

async function readyFixture() {
	const e = await fixture();
	Object.assign(e, {
		AI_LIVE: "true",
		AI_PROVIDER: "cloudflare",
		AI_MODEL: "@cf/aisingapore/gemma-sea-lion-v4-27b-it",
		AI_DAILY_CALLS: "5",
		AI: { run: async () => assert.fail() },
	});
	await save(e, 1, {
		urls: ["https://example.test/article"],
		note: "ส่วนตัว",
		tags: [],
		skipped: 0,
	});
	await sql(e, "UPDATE bookmarks SET public_title='บทเรียน'").run();
	await aiCommand(e, "on");
	return e;
}

const result = { category: "Learning", tags: ["ไทย"], summary_th: "สรุปบทเรียน" };
function deferred() {
	let resolve = () => {};
	const promise = new Promise<void>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

for (const change of [
	"off",
	"epoch",
	"provider",
	"auto",
	"auto reenabled",
	"edit",
	"trash",
]) {
	test("late AI result stays hidden after " + change, async () => {
		const e = await readyFixture();
		const started = deferred();
		const finish = deferred();
		let calls = 0;
		e.AI = {
			run: async () => {
				calls++;
				started.resolve();
				await finish.promise;
				return { response: JSON.stringify(result) };
			},
		};
		const auto = change.startsWith("auto");
		if (auto) await aiCommand(e, "auto on");
		await queueAI(e, "late", 1, auto);
		const sent: string[] = [];
		const work = drain(e, async (text) => {
			sent.push(text);
		});
		await started.promise;
		if (change === "off") await aiCommand(e, "off");
		if (change === "epoch") {
			await aiCommand(e, "off");
			await aiCommand(e, "on");
		}
		if (change === "provider") e.AI_PROVIDER = "none";
		if (auto) await aiCommand(e, "auto off");
		if (change === "auto reenabled") await aiCommand(e, "auto on");
		if (change === "edit") await edit(e, await get(e, 1), { note: "แก้แล้ว" });
		if (change === "trash")
			await edit(e, await get(e, 1), { deleted_at: Date.now() });
		finish.resolve();
		await work;
		assert.equal(calls, 1);
		assert.equal(
			await sql(e, "SELECT status FROM ai_usage").first("status"),
			"done",
		);
		assert.equal(
			await sql(e, "SELECT count(*) n FROM suggestions").first("n"),
			0,
		);
		assert.equal(await sql(e, "SELECT count(*) n FROM ai_cache").first("n"), 0);
		assert.ok(sent.every((text) => !text.includes(result.summary_th)));
	});
}

test("old accept and reject buttons cannot affect a replacement from cache or reuse consent", async () => {
	const e = await readyFixture();
	let calls = 0;
	e.AI = {
		run: async () => {
			calls++;
			return { response: JSON.stringify(result) };
		},
	};
	const chat = { type: "private", id: 123 };
	const from = { id: 123 };
	const click = (update_id: number, data: string) =>
		webhook(
			e,
			{
				update_id,
				callback_query: {
					id: String(update_id),
					from,
					data,
					message: { chat },
				},
			},
			async () => {},
		);
	const preview = async (key: string) => {
		await queueAI(e, key, 1, false);
		const buttons: string[] = [];
		await drain(e, async (_, keys) => {
			buttons.push(...(keys?.flat().map((b) => b.callback_data ?? "") ?? []));
		});
		assert.equal(buttons.length, 2);
		assert.ok(buttons.every((b) => Buffer.byteLength(b) <= 64));
		return buttons;
	};
	const old = await preview("first");
	const newer = await preview("second");
	const originalSummary = (await get(e, 1)).summary;
	assert.equal(calls, 1);
	assert.notDeepEqual(old, newer);
	await click(2, old[0]);
	await click(3, old[1]);
	assert.equal((await get(e, 1)).summary, originalSummary);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM suggestions").first("n"),
		1,
	);
	await aiCommand(e, "off");
	assert.equal(
		await sql(e, "SELECT count(*) n FROM suggestions").first("n"),
		0,
	);
	await aiCommand(e, "on");
	const current = await preview("third");
	await click(4, newer[0]);
	assert.equal((await get(e, 1)).summary, originalSummary);
	await click(5, current[1]);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM suggestions").first("n"),
		0,
	);
	const accepted = await preview("fourth");
	await click(6, accepted[0]);
	await click(7, accepted[0]);
	assert.equal((await get(e, 1)).summary, result.summary_th);
	assert.equal((await get(e, 1)).version, 2);
});

test("cache hit loses permission at its conditional write", async () => {
	const e = await readyFixture();
	let calls = 0;
	const mock = async () => {
		calls++;
		return { text: JSON.stringify(result) };
	};
	const first = await suggest(e, 1, "first", false, Date.now(), mock);
	assert.ok(first);
	await aiCommand(e, "off");
	await aiCommand(e, "on");
	let intercepted = false;
	e.DB = new Proxy(e.DB, {
		get(db, property) {
			if (property !== "batch") return Reflect.get(db, property);
			return async (statements: D1PreparedStatement[]) => {
				if (!intercepted) {
					intercepted = true;
					await aiCommand(e, "off");
				}
				return db.batch(statements);
			};
		},
	});
	const stale = await suggest(e, 1, "cache-hit", false, Date.now(), mock);
	assert.equal(intercepted, true);
	assert.equal(stale, null);
	assert.equal(calls, 1);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM suggestions").first("n"),
		0,
	);
});
test("disclose before enabling, invalidate jobs after toggle, cache safe metadata", async () => {
	const e = await fixture();
	let calls = 0;
	Object.assign(e, {
		AI_LIVE: "true",
		AI_PROVIDER: "cloudflare",
		AI_MODEL: "@cf/aisingapore/gemma-sea-lion-v4-27b-it",
		AI_DAILY_CALLS: "5",
		AI: {
			run: async () => {
				calls++;
			},
		},
	});
	const msg = { from: { id: 123 }, chat: { type: "private", id: 123 } };
	let button = "";
	const send = async (_s: string, keys?: Button[][]) => {
		button = keys?.[0]?.[0]?.callback_data ?? "";
	};
	await webhook(
		e,
		{ message: { ...msg, text: "/ai on" }, update_id: 11 },
		send,
	);
	assert.equal((await settings(e))?.enabled, 0);
	await webhook(
		e,
		{
			callback_query: { id: "y", data: button, from: msg.from, message: msg },
			update_id: 12,
		},
		send,
	);
	assert.equal((await settings(e))?.enabled, 1);
	const [item] = await save(e, 13, {
		urls: ["https://good.com/hidden"],
		note: "personal",
		tags: [],
		skipped: 0,
	});
	await sql(
		e,
		"UPDATE bookmarks SET public_title='ภาษาไทย',description='บทเรียน'",
	).run();
	await webhook(
		e,
		{
			callback_query: { id: "x", data: "ai:1:1", from: msg.from, message: msg },
			update_id: 14,
		},
		send,
	);
	await aiCommand(e, "off");
	await aiCommand(e, "on");
	await sql(e, "UPDATE jobs SET state='pending' WHERE kind='ai'").run();
	await drain(e, async () => {});
	assert.equal(calls, 0);
	const mock = async (_e: unknown, input: string) => {
		calls++;
		assert.doesNotMatch(input, /good|hidden|personal/);
		return {
			text: JSON.stringify({
				category: "Learning",
				tags: ["ไทย"],
				summary_th: "สรุปไทย",
			}),
		};
	};
	await suggest(e, 1, "first", false, Date.now(), mock);
	const refreshed = await suggest(e, 1, "second", false, Date.now(), mock);
	assert.ok(refreshed);
	assert.equal(calls, 1);
	await edit(e, item.row, { title: "ตั้งเอง" });
	await assert.rejects(accept(e, refreshed.ref));
});
test("monetary cap binds across simultaneous calls and rollover", async () => {
	const e = await fixture();
	Object.assign(e, {
		AI_LIVE: "true",
		AI_PROVIDER: "openai",
		AI_MODEL: "gpt-5.6-luna",
		OPENAI_API_KEY: "fake",
		ALLOW_OPENAI: "true",
		OPENAI_MONTHLY_CAP_USD: "0.0011",
		OPENAI_TOTAL_CAP_USD: "0.0011",
		OPENAI_STOP_AT: "2027-01-10T00:00:00Z",
		AI_DAILY_CALLS: "10",
	});
	await save(e, 1, {
		urls: ["https://a.com", "https://b.com"],
		note: "",
		tags: [],
		skipped: 0,
	});
	await sql(e, "UPDATE bookmarks SET public_title='หัวข้อ'||id").run();
	const now = Date.parse("2026-12-31T16:59:00Z");
	await aiCommand(e, "on", now);
	let calls = 0;
	const mock = async () => {
		calls++;
		throw Error("429");
	};
	await Promise.all(
		[1, 2].map((id) => suggest(e, id, "call" + id, false, now, mock)),
	);
	await suggest(e, 2, "newmonth", false, now + 120000, mock);
	assert.equal(calls, 1);
});
