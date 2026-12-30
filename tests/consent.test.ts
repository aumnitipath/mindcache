import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./db";
import { aiCommand, suggest, accept } from "../api/modules/ai/ai";

import { edit, save } from "../api/modules/bookmarks/writes";
import { settings, sql } from "../api/database/db";
import { webhook } from "../api/integrations/telegram/bot";
import { drain } from "../api/jobs/queue";
import type { Button } from "../api/integrations/telegram/transport";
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
	await suggest(e, 1, "second", false, Date.now(), mock);
	assert.equal(calls, 1);
	await edit(e, item.row, { title: "ตั้งเอง" });
	await assert.rejects(accept(e, 1, 1));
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
