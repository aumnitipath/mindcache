import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { webhook } from "../api/integrations/telegram/bot";
import { card } from "../api/integrations/telegram/card";
import {
	button,
	canLink,
	telegram,
	type Button,
	type SendBot,
} from "../api/integrations/telegram/transport";
import { cron } from "../api/modules/automation/automation";
import { get } from "../api/modules/bookmarks/queries";
import { edit, merge } from "../api/modules/bookmarks/writes";
import type { Row } from "../shared/bookmarks";
import { sql } from "../api/database/db";
import { fixture } from "./db";

const link = "https://github.com/example?token=fixture-secret#private-fragment";
const chat = { id: 123, type: "private" };
const from = { id: 123 };
type Call = {
	method: string;
	body: {
		text?: string;
		message_id?: number;
		callback_query_id?: string;
		reply_markup?: { inline_keyboard: Button[][] };
		link_preview_options?: { is_disabled: boolean };
		parse_mode?: string;
	};
};

async function bot(
	t: TestContext,
	respond: (call: Call) => Response | Promise<Response> = () =>
		Response.json({ ok: true }),
) {
	const e = await fixture();
	const send = telegram(e);
	const calls: Call[] = [];
	t.mock.method(
		globalThis,
		"fetch",
		async (input: string, req: RequestInit) => {
			const call = {
				method: new URL(input).pathname.split("/").at(-1) ?? "",
				body: JSON.parse(String(req.body)),
			};
			calls.push(call);
			return respond(call);
		},
	);
	return {
		e,
		calls,
		message: (update_id: number, text: string) =>
			webhook(
				e,
				{
					update_id,
					message: { text, chat, from },
				},
				send,
			),
		click: (
			update_id: number,
			data: string,
			message_id: number | undefined = 77,
		) =>
			webhook(
				e,
				{
					update_id,
					callback_query: {
						id: String(update_id),
						data,
						from,
						message: { chat, message_id },
					},
				},
				send,
			),
	};
}

function keys(call: Call | undefined) {
	return call?.body.reply_markup?.inline_keyboard.flat() ?? [];
}

test("link cards keep the original URL in a validated button and edit favorite/read in place", async (t) => {
	const { e, calls, message, click } = await bot(t);
	await message(1, link + " เก็บไว้อ่าน #ไทย #สอง #สาม #สี่");
	const [saved] = calls;
	assert.match(saved.body.text ?? "", /บันทึกแล้ว.*#1.*ยังไม่อ่าน/);
	assert.equal(saved.body.text?.match(/github\.com/g)?.length, 1);
	assert.doesNotMatch(
		saved.body.text ?? "",
		/fixture-secret|private-fragment|#สี่/,
	);
	assert.match(saved.body.text ?? "", /#ไทย #สอง #สาม \+1/);
	assert.equal(saved.body.parse_mode, undefined);
	assert.equal(saved.body.link_preview_options?.is_disabled, true);
	assert.deepEqual(
		keys(saved).map((b) => b.url ?? b.callback_data),
		[link, "fav:1:1", "read:1:1", "more:1:1"],
	);
	await click(2, "fav:1:1");
	await click(2, "fav:1:1");
	await click(3, "read:1:2");
	assert.deepEqual(
		calls.map((c) => c.method),
		[
			"sendMessage",
			"answerCallbackQuery",
			"editMessageText",
			"answerCallbackQuery",
			"answerCallbackQuery",
			"editMessageText",
		],
	);
	for (const c of [calls[2], calls[5]]) {
		assert.equal(c.body.message_id, 77);
		assert.equal(c.body.link_preview_options?.is_disabled, true);
		assert.equal(c.body.parse_mode, undefined);
	}
	assert.deepEqual(
		keys(calls[5]).find((b) => b.callback_data === "fav:1:3"),
		{
			text: "★ เลิกโปรด",
			callback_data: "fav:1:3",
		},
	);
	assert.match(calls[5].body.text ?? "", /#1.*อ่านแล้ว/);
	const row = await get(e, 1);
	assert.deepEqual(
		[row.favorite, row.is_read, row.version, row.original_url],
		[1, 1, 3, link],
	);
});

test("more and back change the keyboard in place and a stale tap only refreshes the card", async (t) => {
	const { e, calls, message, click } = await bot(t);
	await message(1, link);
	await click(2, "more:1:1");
	assert.equal(calls.at(-1)?.method, "editMessageReplyMarkup");
	assert.equal(calls.at(-1)?.body.text, undefined);
	assert.deepEqual(
		keys(calls.at(-1)).map((b) => b.callback_data),
		[
			"remind:1:1",
			"folder:1:1",
			"tags:1:1",
			"note:1:1",
			"title:1:1",
			"delete:1:1",
			"back:1:1",
		],
	);
	await click(3, "back:1:1");
	assert.equal(calls.at(-1)?.method, "editMessageReplyMarkup");
	assert.equal(keys(calls.at(-1)).length, 4);
	await edit(e, await get(e, 1), { title: "ชื่อจากแอป" });
	await click(4, "fav:1:1");
	assert.equal(calls.at(-1)?.method, "editMessageText");
	assert.match(calls.at(-1)?.body.text ?? "", /ข้อมูลเปลี่ยนแล้ว.*\nชื่อจากแอป/);
	assert.equal((await get(e, 1)).favorite, 0);
	assert.equal((await get(e, 1)).version, 2);
});

test("trash duplicates keep their status and permanent deletion requires another confirmation", async (t) => {
	const { e, calls, message, click } = await bot(t);
	await message(1, link);
	await click(2, "delete:1:1");
	assert.equal((await get(e, 1)).deleted_at, null);
	assert.ok(keys(calls.at(-1)).some((b) => b.callback_data === "confirm:1:1"));
	await click(3, "confirm:1:1");
	await message(4, link);
	assert.match(calls.at(-1)?.body.text ?? "", /อยู่ในถังขยะ/);
	assert.doesNotMatch(calls.at(-1)?.body.text ?? "", /บันทึกแล้ว/);
	assert.deepEqual(
		keys(calls.at(-1)).map((b) => b.callback_data),
		["undo:1:2", "purge:1:2"],
	);
	await click(5, "purge:1:2");
	assert.ok((await get(e, 1)).deleted_at);
	assert.ok(keys(calls.at(-1)).some((b) => b.callback_data === "destroy:1:2"));
	await click(6, "undo:1:2");
	assert.equal((await get(e, 1)).deleted_at, null);
	await click(7, "destroy:1:2");
	assert.equal((await get(e, 1)).version, 3);
	await click(8, "confirm:1:3");
	await click(9, "purge:1:4");
	assert.ok(keys(calls.at(-1)).some((b) => b.callback_data === "destroy:1:4"));
	await click(10, "destroy:1:4");
	await click(10, "destroy:1:4");
	assert.equal(await sql(e, "SELECT COUNT(*) AS n FROM bookmarks").first("n"), 0);
});

test("card rendering compacts duplicate display fields without changing saved values", async () => {
	const sent: Parameters<SendBot>[] = [];
	const send: SendBot = async (...args) => {
		sent.push(args);
	};
	const row: Row = {
		id: Number.MAX_SAFE_INTEGER,
		version: Number.MAX_SAFE_INTEGER,
		created_at: 1,
		original_url: link,
		title: "  คู่มือ    ไทย ",
		folder: "พัฒนา",
		note: "คู่มือ\tไทย",
		tags: ["ไทย", "สอง", "สาม", "สี่"],
		favorite: 0,
		is_read: 0,
		summary: "คำสรุป " + link,
		deleted_at: null,
		folder_id: 1,
		source: "manual",
	};
	await card(send, row);
	assert.equal(sent[0][0].match(/คู่มือ ไทย/g)?.length, 1);
	assert.doesNotMatch(sent[0][0], /คำสรุป/);
	assert.equal(row.note, "คู่มือ\tไทย");
	const emoji = "👩🏽‍💻";
	await card(send, {
		...row,
		original_url: "",
		title: emoji.repeat(200),
		note: "",
		tags: [],
		folder: "",
	});
	const title = sent[1][0].split("\n")[1];
	assert.match(title, /…$/);
	assert.ok(title.length < 250);
	assert.equal(title.replaceAll(emoji, ""), "…");
	assert.match(sent[1][0], /จากข้อมูลหน้าเว็บ/);
	assert.doesNotMatch(sent[1][0], /fixture-secret/);
	assert.equal(
		sent[1][1]?.flat().some((b) => b.url),
		false,
	);
	assert.ok(
		sent
			.flatMap(([, k]) => k?.flat() ?? [])
			.every(
				(b) =>
					!b.callback_data || Buffer.byteLength(b.callback_data, "utf8") <= 64,
			),
	);
	await card(send, {
		...row,
		original_url: "https://user:pass@example.com/a",
		title: "",
		note: "",
		summary: "",
		tags: [],
		folder: "",
	});
	assert.equal(
		sent[2][1]?.flat().some((b) => b.url),
		false,
	);
	assert.doesNotMatch(sent[2][0], /user:pass|undefined|null/);
});

test("an uneditable card falls back once, while 429, timeout and an unchanged card never resend", async (t) => {
	for (const [description, status, newMessages] of [
		["Bad Request: message to edit not found", 400, 2],
		["Bad Request: message is not modified", 400, 1],
		["Bad Request: unrelated rejection", 400, 1],
		["Too Many Requests", 429, 1],
		["timeout", 0, 1],
	] as const) {
		await t.test(description, async (sub) => {
			const { e, calls, message, click } = await bot(sub, (c) => {
				if (c.method !== "editMessageText") return Response.json({ ok: true });
				if (!status) throw new DOMException("fixture timeout", "TimeoutError");
				return Response.json(
					{
						ok: false,
						error_code: status,
						description,
						parameters: { retry_after: 120 },
					},
					{ status },
				);
			});
			await message(1, link);
			await click(2, "fav:1:1");
			await click(2, "fav:1:1");
			assert.equal(
				calls.filter((c) => c.method === "editMessageText").length,
				1,
			);
			assert.equal(
				calls.filter((c) => c.method === "sendMessage").length,
				newMessages,
			);
			assert.equal((await get(e, 1)).favorite, 1);
			assert.equal((await get(e, 1)).version, 2);
		});
	}
});

test("a delayed edit leaves one committed mutation and a completed replay only acknowledges", async (t) => {
	let enter!: () => void;
	let release!: () => void;
	const editing = new Promise<void>((r) => {
		enter = r;
	});
	const delayed = new Promise<void>((r) => {
		release = r;
	});
	const { e, calls, message, click } = await bot(t, async (c) => {
		if (c.method === "editMessageText") {
			enter();
			await delayed;
		}
		return Response.json({ ok: true });
	});
	await message(1, link);
	const clickPending = click(2, "fav:1:1");
	try {
		await Promise.race([editing, clickPending]);
		assert.deepEqual(
			calls.map((c) => c.method),
			["sendMessage", "answerCallbackQuery", "editMessageText"],
		);
		assert.equal((await get(e, 1)).favorite, 1);
		await assert.rejects(click(2, "fav:1:1"), /busy/);
	} finally {
		release();
		await clickPending;
	}
	await click(2, "fav:1:1");
	assert.equal((await get(e, 1)).version, 2);
	assert.equal(
		await sql(e, "SELECT nonce FROM processed_updates WHERE update_id=2").first(
			"nonce",
		),
		"done",
	);
	assert.equal(calls.filter((c) => c.method === "sendMessage").length, 1);
});

test("callback_data accepts 64 UTF-8 bytes and rejects larger values before a write", async (t) => {
	assert.equal(
		Buffer.byteLength(button("ปุ่ม", "ก".repeat(21) + "a").callback_data ?? ""),
		64,
	);
	assert.throws(() => button("ปุ่ม", "ก".repeat(22)), /ข้อมูลไม่ถูกต้อง/);

	const { e, calls, message, click } = await bot(t);
	await message(1, link);
	await click(2, "fav:1:1:" + "ก".repeat(20));
	assert.deepEqual(
		calls.slice(1).map((c) => c.method),
		["answerCallbackQuery", "sendMessage"],
	);
	assert.equal((await get(e, 1)).favorite, 0);
});

test("the more menu includes AI only after owner consent with a configured fixture provider", async (t) => {
	const { e, calls, message, click } = await bot(t);
	let providerCalls = 0;
	Object.assign(e, {
		AI_PROVIDER: "cloudflare",
		AI_MODEL: "@cf/aisingapore/gemma-sea-lion-v4-27b-it",
		AI_LIVE: "true",
		AI_DAILY_CALLS: "1",
		AI: {
			run: async () => {
				providerCalls++;
			},
		},
	});
	await message(1, link);
	await click(2, "more:1:1");
	assert.equal(
		keys(calls.at(-1)).some((b) => b.callback_data === "ai:1:1"),
		false,
	);
	await message(3, "/ai on");
	const consent = keys(calls.at(-1))[0]?.callback_data;
	assert.ok(consent);
	await click(4, consent);
	await click(5, "more:1:1");
	assert.ok(keys(calls.at(-1)).some((b) => b.callback_data === "ai:1:1"));
	const text = "Synthetic reading note";
	assert.equal(await merge(e, [{
		original_url: "", original_content: text, capture_source: "ios_shortcut",
		title: text, note: "", tags: [], path: ["Inbox"], favorite: 0,
		is_read: 0, created_at: 1, deleted_at: null, summary: null,
	}], true), 1);
	await click(6, "more:2:1");
	assert.ok(keys(calls.at(-1)).some((b) => b.callback_data === "back:2:1"));
	assert.equal(
		keys(calls.at(-1)).some((b) => b.callback_data === "ai:2:1"),
		false,
	);
	assert.equal(providerCalls, 0);
});

test("URL queries without a scheme stay out of cards and list labels", async (t) => {
	const { e, calls, message, click } = await bot(t);
	await message(1, link);
	const title = "Read example.test/path?token=fixture-title";
	const note =
		"See //another.test/path?key=fixture-note and third.test?sig=fixture-third";
	await edit(e, await get(e, 1), { title, note });
	await message(2, "/list");
	assert.match(keys(calls.at(-1))[0]?.text ?? "", /Read example\.test$/);
	await click(3, "show:1:2");
	assert.match(
		calls.at(-1)?.body.text ?? "",
		/See another\.test and third\.test/,
	);
	assert.doesNotMatch(
		calls.at(-1)?.body.text ?? "",
		/fixture-(?:title|note|third)/,
	);
	assert.equal(keys(calls.at(-1))[0]?.url, link);
	const saved = await get(e, 1);
	assert.equal(saved.title, title);
	assert.equal(saved.note, note);
});


test("URL redaction preserves dotted titles, code paths and numeric fractions in display text", async (t) => {
	const { e, calls, message, click } = await bot(t);
	await message(1, link);
	const title = "Node.js/TypeScript";
	const note = "1.5/2 alongside a//b";
	await edit(e, await get(e, 1), { title, note });
	await click(2, "show:1:2");
	assert.ok(calls.at(-1)?.body.text?.includes(title));
	assert.ok(calls.at(-1)?.body.text?.includes(note));
});

// Telegram rejects the whole message when a URL button has a dotless host.
// It sees the raw text, not the host that URL would normalize.
function rejectDotlessButtons(call: Call) {
	const rejected = keys(call).some(
		(b) => b.url && !b.url.split("/")[2].includes("."),
	);
	return rejected
		? Response.json(
				{ ok: false, error_code: 400, description: "Bad Request" },
				{ status: 400 },
			)
		: Response.json({ ok: true });
}

test("a dotless host is confirmed without a URL button and keeps its card usable", async (t) => {
	const { e, calls, message, click } = await bot(t, rejectDotlessButtons);
	await message(1, "http://localhost:3000/a https://example.com/b");
	assert.deepEqual(
		calls.map((c) => [
			c.body.text?.split("\n")[1],
			keys(c).find((b) => b.url)?.url,
		]),
		[
			["localhost", undefined],
			["example.com", "https://example.com/b"],
		],
	);
	assert.equal((await get(e, 1)).original_url, "http://localhost:3000/a");
	await click(2, "show:1:1");
	assert.deepEqual(
		keys(calls.at(-1))
			.map((b) => b.callback_data)
			.filter((data) => !data?.startsWith("quick:")),
		["fav:1:1", "read:1:1", "more:1:1"],
	);
});

test("one rejected card does not hide the other links saved by the same message", async (t) => {
	let sends = 0;
	const { calls, message } = await bot(t, () =>
		sends++
			? Response.json({ ok: true })
			: Response.json({ ok: false, error_code: 400 }, { status: 400 }),
	);
	await message(1, "https://example.com/a https://example.com/b");
	assert.deepEqual(
		calls.map((c) => c.body.text?.match(/#\d+/)?.[0]),
		["#1", "#1", "#2"],
	);
	assert.match(calls[1].body.text ?? "", /^บันทึกแล้ว · #1/);
	assert.deepEqual(keys(calls[1]), []);
});

test("a rejected confirmation still lets the next link through, but 429 stops", async (t) => {
	for (const [status, expected] of [
		[400, ["#1", "#1", "#2"]],
		[429, ["#1", "#1"]],
	] as const) {
		const results = [400, status];
		const { calls, message } = await bot(t, () => {
			const error_code = results.shift();
			return error_code
				? Response.json({ ok: false, error_code }, { status: error_code })
				: Response.json({ ok: true });
		});
		await message(1, "https://example.com/a https://example.com/b");
		assert.deepEqual(
			calls.map((c) => c.body.text?.match(/#\d+/)?.[0]),
			expected,
		);
		t.mock.restoreAll();
	}
});

test("URL buttons check the host as Telegram receives it", async (t) => {
	for (const [raw, linked] of [
		["https://example.com:8080/a", true],
		["http://127.0.0.1/a", true],
		["http://[::1]:8080/a", true],
		["http://nas:8080/a.b", false],
		["http://nas?next=a.b", false],
		["http://nas./a", false],
		["http://2130706433/a", false],
		["http://example%2Ecom/a", false],
		["http://nas。local/a", false],
	] as const)
		assert.equal(canLink(raw), linked, raw);
	const { calls, message } = await bot(t, rejectDotlessButtons);
	await message(1, "http://2130706433/a");
	assert.equal(calls.length, 1);
	assert.match(calls[0].body.text ?? "", /^บันทึกแล้ว · #1/);
});

test("the export reply warns about every change that restarts it", async (t) => {
	const { calls, message } = await bot(t);
	await message(1, "/export");
	assert.match(calls[0].body.text ?? "", /เพิ่มหรือแก้.*Mini App/);
});

test("the weekly digest opens a dotless link through its card instead of failing", async (t) => {
	const { e, calls, message } = await bot(t, rejectDotlessButtons);
	await message(1, "http://nas/a https://example.com/b");
	const due = Date.now();
	await sql(e, "UPDATE bookmarks SET created_at=1").run();
	await sql(
		e,
		"INSERT INTO settings(owner_id,digest_due) VALUES('123',?)",
		due,
	).run();
	await cron(e, telegram(e), due);
	assert.deepEqual(
		keys(calls.at(-1)).map((b) => b.url ?? b.callback_data),
		["show:1:1", "https://example.com/b"],
	);
	assert.equal(
		await sql(e, "SELECT status FROM delivery_log").first("status"),
		"sent",
	);
});

for (const [reason, response] of [
	["429", () => Response.json({ ok: false, error_code: 429 }, { status: 429 })],
	["an unknown result", () => Promise.reject(Error("timeout"))],
] as const)
	test("saving several links stops sending cards after " + reason, async (t) => {
		const { e, calls, message } = await bot(t, response);
		await message(1, "https://example.com/a https://example.com/b");
		assert.equal(calls.length, 1);
		assert.equal(await sql(e, "SELECT count(*) n FROM bookmarks").first("n"), 2);
	});
