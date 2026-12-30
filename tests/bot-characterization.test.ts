import assert from "node:assert/strict";
import test from "node:test";
import { get, list } from "../api/modules/bookmarks/queries";
import { save } from "../api/modules/bookmarks/writes";
import { webhook } from "../api/integrations/telegram/bot";
import { job, sql } from "../api/database/db";
import { drain } from "../api/jobs/queue";
import type { SendBot } from "../api/integrations/telegram/transport";
import { fixture } from "./db";

async function botFixture() {
	const e = await fixture();
	const chat = { id: 123, type: "private" };
	const from = { id: 123 };
	const sent: Parameters<SendBot>[] = [];
	const send: SendBot = async (...args) => {
		sent.push(args);
	};
	return {
		e,
		sent,
		send,
		message: (update_id: number, text: string) =>
			webhook(e, { update_id, message: { text, chat, from } }, send),
		click: (update_id: number, data: string) =>
			webhook(
				e,
				{
					update_id,
					callback_query: {
						id: String(update_id),
						data,
						from,
						message: { chat },
					},
				},
				send,
			),
	};
}

const sample = "https://github.com/example/reading-list";

test("capture and favorite preserve Thai card, keyboard, callback acknowledgment and replay handling", async () => {
	const { e, sent, message, click } = await botFixture();
	const text = sample + " อ่านตอนว่าง #เอกสาร";
	await message(1, text);
	await message(1, text);
	const details = ` #1 · github.com\n${sample}\nDevelopment #เอกสาร\nอ่านตอนว่าง`;
	assert.deepEqual(sent, [
		[
			"เพิ่มแล้ว" + details,
			[
				[
					{ text: "อ่านแล้ว", callback_data: "read:1:1" },
					{ text: "โปรด", callback_data: "fav:1:1" },
					{ text: "หมวด", callback_data: "folder:1:1" },
				],
				[
					{ text: "แท็ก", callback_data: "tags:1:1" },
					{ text: "โน้ต", callback_data: "note:1:1" },
					{ text: "ชื่อ", callback_data: "title:1:1" },
				],
				[
					{ text: "เตือน", callback_data: "remind:1:1" },
					{ text: "แนะนำด้วย AI", callback_data: "ai:1:1" },
					{ text: "ลบ", callback_data: "delete:1:1" },
				],
			],
		],
	]);
	await click(2, "fav:1:1");
	await click(2, "fav:1:1");
	assert.equal(sent.length, 4);
	assert.deepEqual(sent[1], ["", undefined, "2"]);
	assert.equal(sent[2][0], details);
	assert.deepEqual(sent[2][1]?.[0][1], {
		text: "เลิกโปรด",
		callback_data: "fav:1:2",
	});
	assert.deepEqual(sent[3], ["", undefined, "2"]);
	const bookmarks = await list(e, {});
	assert.equal(bookmarks.length, 1);
	const [bookmark] = bookmarks;
	assert.equal(bookmark.favorite, 1);
	assert.equal(bookmark.version, 2);
});

test("cancelling or expiring a pending note keeps the original bookmark", async (t) => {
	const { e, sent, message, click } = await botFixture();
	const now = Date.parse("2027-01-01T08:00:00Z");
	const clock = t.mock.method(Date, "now", () => now);
	await message(1, sample);
	const before = await get(e, 1);
	await click(2, "note:1:1");
	assert.deepEqual(sent.slice(-2), [
		["", undefined, "2"],
		[
			"พิมพ์โน้ต ภายใน 10 นาที หรือ /cancel\nพิมพ์ข้อความก่อนลิงก์เพื่อใส่ในโน้ต ถ้าขึ้นต้นด้วยลิงก์จะบันทึกเป็นบุ๊กมาร์ก",
		],
	]);
	await message(3, "/cancel");
	assert.deepEqual(sent.at(-1), ["ยกเลิกแล้ว"]);
	await message(4, "ยังไม่แก้โน้ต");
	assert.match(sent.at(-1)?.[0] ?? "", /^ส่งลิงก์/);
	assert.deepEqual(await get(e, 1), before);
	await click(5, "note:1:1");
	clock.mock.mockImplementation(() => now + 600001);
	await message(6, "พ้นเวลาตอบแล้ว");
	assert.match(sent.at(-1)?.[0] ?? "", /^ส่งลิงก์/);
	assert.deepEqual(await get(e, 1), before);
});

test("429 delays an export retry and an uncertain transport timeout never resends", async (t) => {
	const e = await fixture();
	const now = Date.parse("2027-01-01T08:00:00Z");
	t.mock.method(Date, "now", () => now);
	await save(e, 1, { urls: ["https://a.com"], tags: [], note: "", skipped: 0 });
	await job(e, "export:1", "export", { part: 1 }, now).run();
	await drain(e, async () => {}, now, 2);
	const run = await sql(e, "SELECT run_id FROM export_runs").first<string>(
		"run_id",
	);
	assert.ok(run);
	const key = run + ":1.json";
	const filename = "mindcache-" + run + "-1.json";
	const files: string[] = [];
	t.mock.method(
		globalThis,
		"fetch",
		async (url: string, request: RequestInit) => {
			assert.equal(url, "https://api.telegram.org/botfixture/sendDocument");
			assert.equal(request.method, "POST");
			assert.ok(request.body instanceof FormData);
			const file = request.body.get("document");
			assert.ok(file instanceof File);
			files.push(file.name);
			if (files.length === 1)
				return Response.json(
					{ ok: false, error_code: 429, parameters: { retry_after: 300 } },
					{ status: 429 },
				);
			throw new DOMException("fixture timeout", "TimeoutError");
		},
	);
	const state = () =>
		sql(
			e,
			"SELECT state, attempts, due FROM jobs WHERE job_key=?",
			key,
		).first();
	await drain(e, undefined, now, 1);
	assert.deepEqual(await state(), {
		state: "pending",
		attempts: 1,
		due: now + 300000,
	});
	await drain(e, async () => {}, now + 299999);
	assert.deepEqual(files, [filename]);
	await drain(e, undefined, now + 300000, 1);
	await drain(e, async () => {}, now + 3600000);
	assert.deepEqual(files, [filename, filename]);
	const final = await state();
	assert.equal(final?.state, "unknown");
	assert.equal(final?.attempts, 2);
});

test("disabled AI preserves capture and never calls a provider from the bot or job queue", async () => {
	const { e, sent, send, message, click } = await botFixture();
	let calls = 0;
	Object.assign(e, {
		AI_PROVIDER: "cloudflare",
		AI_MODEL: "@cf/aisingapore/gemma-sea-lion-v4-27b-it",
		AI_LIVE: "true",
		AI_DAILY_CALLS: "1",
		AI: {
			run: async () => {
				calls++;
			},
		},
	});
	await message(1, sample);
	await sql(
		e,
		"UPDATE bookmarks SET public_title=? WHERE id=1",
		"คู่มืออ่านเล่น",
	).run();
	await click(2, "ai:1:1");
	assert.deepEqual(sent.at(-2), ["", undefined, "2"]);
	assert.match(sent.at(-1)?.[0] ?? "", /enabled=false/);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM jobs WHERE kind='ai'").first("n"),
		0,
	);
	await job(e, "fixture-ai", "ai", {
		id: 1,
		auto: false,
		provider: "cloudflare",
		epoch: 0,
	}).run();
	await drain(e, send);
	assert.deepEqual(sent.at(-1), ["ใช้กฎเดิม ดูเหตุผลที่ /ai status"]);
	assert.equal(calls, 0);
	assert.equal(await sql(e, "SELECT count(*) n FROM ai_usage").first("n"), 0);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM suggestions").first("n"),
		0,
	);
	assert.equal((await get(e, 1)).original_url, sample);
});
