import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./db";
import { webhook } from "../api/integrations/telegram/bot";
import { settings, sql } from "../api/database/db";
import { save } from "../api/modules/bookmarks/writes";
import { get, list } from "../api/modules/bookmarks/queries";
import { Delivery } from "../api/integrations/telegram/transport";
import type { Message } from "../api/url";

async function chatFixture() {
	const e = await fixture();
	const chat = { id: 123, type: "private" },
		from = { id: 123 };
	const replies: string[] = [];
	let buttons: string[] = [];
	const send = async (text: string, keys?: { callback_data?: string }[][]) => {
		if (text) replies.push(text);
		buttons = keys?.flat().map((key) => key.callback_data ?? "") ?? [];
	};
	const msg = (update_id: number, content: Message) =>
		webhook(e, { update_id, message: { ...content, chat, from } }, send);
	const click = (update_id: number, data: string) =>
		webhook(
			e,
			{
				update_id,
				callback_query: {
					id: String(update_id),
					from,
					message: { chat },
					data,
				},
			},
			send,
		);
	await msg(1, { text: "https://github.com/microsoft/TypeScript #dev" });
	return { e, msg, click, replies, buttons: () => buttons };
}

test("exactly ten items have no phantom next page", async () => {
	const { e, msg, buttons } = await chatFixture();
	await save(e, 2, {
		urls: Array.from({ length: 9 }, (_, n) => "https://example.test/" + n),
		note: "",
		tags: [],
		skipped: 0,
	});
	await msg(3, { text: "/list" });
	assert.equal(buttons().length, 10);
	assert.ok(buttons().every((button) => button.startsWith("show:")));
});

test("listing eleven bookmarks does not discard the pending note", async () => {
	const { e, msg, click, buttons } = await chatFixture();
	await save(e, 2, {
		urls: Array.from({ length: 10 }, (_, n) => "https://example.test/" + n),
		note: "",
		tags: [],
		skipped: 0,
	});
	await click(3, "note:1:1");
	await msg(4, { text: "/list" });
	assert.equal(buttons().length, 11);
	await msg(5, { text: "อ่านต่อพรุ่งนี้" });
	assert.equal((await get(e, 1)).note, "อ่านต่อพรุ่งนี้");
});

test("a legacy menu stays usable after an edit starts and continues with a cursor", async () => {
	const { e, click, buttons, replies } = await chatFixture();
	await save(e, 2, {
		urls: Array.from({ length: 10 }, (_, n) => "https://example.test/" + n),
		note: "",
		tags: [],
		skipped: 0,
	});
	await save(e, 3, {
		urls: Array.from(
			{ length: 10 },
			(_, n) => "https://example.test/extra-" + n,
		),
		note: "",
		tags: [],
		skipped: 0,
	});
	await sql(
		e,
		"INSERT INTO settings(owner_id,conversation,ttl) VALUES(?,?,?)",
		"123",
		JSON.stringify({ ref: "legacy", filter: { view: "list", page: 2 } }),
		Date.now() + 600000,
	).run();
	await click(4, "note:1:1");
	await click(5, "next:legacy");
	assert.equal(replies.at(-1), "บุ๊กมาร์ก · หน้า 2");
	assert.deepEqual(
		buttons().slice(0, -1),
		Array.from({ length: 10 }, (_, i) => "show:" + (11 - i) + ":1"),
	);
	const next = buttons().at(-1) ?? "";
	assert.match(next, /^next:/);
	await click(6, next);
	assert.equal(replies.at(-1), "บุ๊กมาร์ก · หน้า 3");
	assert.deepEqual(buttons(), ["show:1:1"]);
});

test("two menus, consent and a pending note survive interleaved clicks and new captures", async () => {
	const { e, msg, click, replies, buttons } = await chatFixture();
	Object.assign(e, {
		AI_LIVE: "true",
		AI_PROVIDER: "cloudflare",
		AI_MODEL: "@cf/aisingapore/gemma-sea-lion-v4-27b-it",
		AI_DAILY_CALLS: "1",
		AI: { run: async () => assert.fail() },
	});
	await save(e, 2, {
		urls: Array.from({ length: 11 }, (_, n) => "https://example.test/" + n),
		note: "",
		tags: [],
		skipped: 0,
	});
	await click(3, "note:1:1");
	await msg(4, { text: "/list" });
	const all = buttons().at(-1) ?? "";
	assert.match(all, /^next:/);
	await msg(5, { text: "/search example.test" });
	const filtered = buttons().at(-1) ?? "";
	assert.match(filtered, /^next:/);
	await msg(6, { text: "/ai on" });
	const consent = buttons()[0];
	assert.match(consent, /^enable:/);
	await click(7, consent.replace("enable:", "next:"));
	assert.equal((await settings(e))?.enabled, 0);
	await click(8, all);
	assert.equal(replies.at(-1), "บุ๊กมาร์ก · หน้า 2");
	assert.deepEqual(buttons(), ["show:2:1", "show:1:1"]);
	await click(9, consent);
	assert.equal((await settings(e))?.enabled, 1);
	await click(10, consent);
	assert.match(replies.at(-1) ?? "", /ข้อมูลไม่ถูกต้อง/);
	const note = "แหล่งอ้างอิง https://other.test/reference";
	await msg(11, { text: note });
	await msg(11, { text: note });
	assert.equal((await get(e, 1)).note, note);
	assert.equal((await get(e, 1)).version, 2);
	await msg(12, { text: "https://example.test/new" });
	await click(13, filtered);
	assert.deepEqual(buttons(), ["show:2:1"]);
});

test("cancel and expiry invalidate menu and consent references", async (t) => {
	const { e, msg, click, replies, buttons } = await chatFixture();
	const now = Date.parse("2027-01-01T08:00:00Z");
	const clock = t.mock.method(Date, "now", () => now);
	await save(e, 2, {
		urls: Array.from({ length: 10 }, (_, n) => "https://example.test/" + n),
		note: "",
		tags: [],
		skipped: 0,
	});
	await msg(3, { text: "/list" });
	const menu = buttons().at(-1);
	assert.ok(menu);
	await msg(4, { text: "/ai on" });
	const consent = buttons()[0];
	await msg(5, { text: "/cancel" });
	await click(6, menu);
	assert.match(replies.at(-1) ?? "", /ข้อมูลไม่ถูกต้อง/);
	await click(7, consent);
	assert.match(replies.at(-1) ?? "", /ข้อมูลไม่ถูกต้อง/);
	await msg(8, { text: "/list" });
	const expiring = buttons().at(-1);
	assert.ok(expiring);
	await msg(9, { text: "/ai on" });
	const expiringConsent = buttons()[0];
	clock.mock.mockImplementation(() => now + 600000);
	await click(10, expiring);
	assert.match(replies.at(-1) ?? "", /ข้อมูลไม่ถูกต้อง/);
	await click(11, expiringConsent);
	assert.match(replies.at(-1) ?? "", /ข้อมูลไม่ถูกต้อง/);
});

test("Facebook share after folder and favorite saves once and exits the stale edit", async () => {
	const { e, msg, click, replies } = await chatFixture();
	await click(2, "folder:1:1");
	await click(3, "fav:1:1");
	const text = "https://www.facebook.com/share/p/example123/?mibextid=wwXIfr";
	const message = {
		text,
		entities: [{ type: "url", offset: 0, length: text.length }],
	};
	await msg(4, message);
	assert.match(replies.at(-1) ?? "", /^บันทึกแล้ว/);
	await msg(4, message);
	await msg(5, message);
	assert.match(replies.at(-1) ?? "", /^มีอยู่แล้ว/);
	await msg(6, { text: "ทดสอบ" });
	assert.match(replies.at(-1) ?? "", /ส่งลิงก์/);
	const rows = await list(e, {});
	assert.equal(rows.length, 2);
	assert.equal(rows[0].original_url, text);
	assert.equal(rows[0].folder, "Inbox");
	assert.equal(rows[1].folder, "Development");
	assert.equal(rows[1].favorite, 1);
});

test("links bypass active edits across platforms without modifying the old bookmark", async () => {
	const { e, msg, click } = await chatFixture();
	const urls = [
		"https://www.instagram.com/reel/AbC/?igsh=abc",
		"https://www.tiktok.com/@name/video/1234567890",
		"https://youtu.be/abc?t=30",
		"https://x.com/example/status/123?s=20",
		"https://maps.app.goo.gl/ABC",
	];
	const before = await get(e, 1);
	await click(2, "title:1:1");
	await msg(3, { text: urls[0] + " ดูทีหลัง #คลิป" });
	await click(4, "tags:1:1");
	await msg(5, { text: urls[1] });
	await click(6, "note:1:1");
	await msg(7, { text: urls[2] });
	await click(8, "folder:1:1");
	await msg(9, {
		caption: "🍋 โพสต์ " + urls[4],
		caption_entities: [
			{ type: "text_link", offset: 3, length: 5, url: urls[3] },
		],
	});
	await msg(10, { text: "ทดสอบ" });
	assert.deepEqual(await get(e, 1), before);
	const saved = (await list(e, {})).slice(0, -1).reverse();
	assert.deepEqual(
		saved.map((b) => b.original_url),
		urls,
	);
	assert.equal(saved[0].note, "ดูทีหลัง");
	assert.deepEqual(saved[0].tags, ["คลิป"]);
});

test("a link followed by a description is a bookmark even during note editing", async () => {
	const { e, msg, click } = await chatFixture();
	await click(2, "note:1:1");
	await msg(3, { text: "https://www.threads.net/@user/post/abc อ่านต่อ #ไทย" });
	assert.equal((await get(e, 1)).note, "");
	const [row] = await list(e, {});
	assert.equal(row.original_url, "https://www.threads.net/@user/post/abc");
	assert.equal(row.note, "อ่านต่อ");
	assert.deepEqual(row.tags, ["ไทย"]);
});

test("a prose note keeps a Telegram text_link target and refuses mixed invalid references", async () => {
	const { e, msg, click, replies } = await chatFixture();
	await click(2, "note:1:1");
	await msg(3, {
		text: "อ้างอิง https://example.com https://user:pass@example.com",
	});
	assert.equal((await list(e, {})).length, 1);
	assert.equal((await get(e, 1)).note, "");
	assert.doesNotMatch(replies.at(-1) ?? "", /user:pass/);
	const prefix = "📚 ที่มา ";
	const label = "เอกสาร";
	const url = "https://docs.google.com/document/d/abc/edit";
	await msg(4, {
		text: prefix + label,
		entities: [
			{ type: "text_link", offset: prefix.length, length: label.length, url },
		],
	});
	assert.equal((await get(e, 1)).note, prefix + label + " (" + url + ")");
	assert.equal((await list(e, {})).length, 1);
});

test("a hashtag prefix keeps the original link in a note", async () => {
	const { e, msg, click } = await chatFixture();
	await click(2, "note:1:1");
	const text = "#อ้างอิง https://example.com";
	await msg(3, { text });
	assert.equal((await get(e, 1)).note, text);
	assert.equal((await list(e, {})).length, 1);
});

test("a rejected URL cannot replace a title or consume the edit prompt", async () => {
	const { e, msg, click, replies } = await chatFixture();
	await click(2, "title:1:1");
	await msg(3, { text: "https://user:pass@example.com/page" });
	assert.equal((await get(e, 1)).title, "github.com");
	assert.match(replies.at(-1) ?? "", /ลิงก์/);
	assert.doesNotMatch(replies.at(-1) ?? "", /user:pass/);
	await msg(4, { text: "โปรเจกต์" });
	assert.equal((await get(e, 1)).title, "โปรเจกต์");
});

test("a failed save preserves the folder prompt until the same update succeeds", async () => {
	const { e, msg, click } = await chatFixture();
	await click(2, "folder:1:1");
	const message = { text: "https://t.me/example/1" };
	await sql(
		e,
		"CREATE TRIGGER unavailable BEFORE INSERT ON jobs BEGIN SELECT RAISE(ABORT,'fixture'); END",
	).run();
	await assert.rejects(msg(3, message));
	assert.equal((await list(e, {})).length, 1);
	assert.ok(
		await sql(
			e,
			"SELECT 1 FROM settings WHERE conversation IS NOT NULL",
		).first(),
	);
	await sql(e, "DROP TRIGGER unavailable").run();
	await msg(3, message);
	await msg(4, { text: "ไม่ใช่ชื่อหมวด" });
	assert.equal((await get(e, 1)).folder, "Development");
	assert.equal((await get(e, 2)).original_url, message.text);
});

test("failure finalizing a note cannot turn its URL into a bookmark on retry", async () => {
	const { e, msg, click } = await chatFixture();
	await click(2, "note:1:1");
	const note = { text: "ที่มา https://example.com/reference" };
	await sql(
		e,
		`CREATE TRIGGER fail_done BEFORE UPDATE OF nonce ON processed_updates
		WHEN NEW.update_id=3 AND NEW.nonce='done' BEGIN SELECT RAISE(ABORT,'fixture'); END`,
	).run();
	await assert.rejects(msg(3, note));
	await sql(e, "DROP TRIGGER fail_done").run();
	await sql(
		e,
		"UPDATE processed_updates SET created_at=0 WHERE update_id=3",
	).run();
	await msg(3, note);
	assert.equal((await list(e, {})).length, 1);
	const row = await get(e, 1);
	assert.equal(row.note, note.text);
	assert.equal(row.version, 2);
});

test("replayed note with URL cannot become a new bookmark, stale button returns latest", async () => {
	const e = await fixture(),
		chat = { id: 123, type: "private" },
		from = { id: 123 };
	const send = async () => {};
	const msg = (update_id: number, text: string) =>
		webhook(e, { update_id, message: { text, chat, from } }, send);
	await msg(1, "https://example.com");
	await webhook(
		e,
		{
			update_id: 2,
			callback_query: { id: "b", from, message: { chat }, data: "note:1:1" },
		},
		send,
	);
	await msg(3, "ที่มา https://other.com");
	await msg(3, "ที่มา https://other.com");
	assert.equal((await list(e, {})).length, 1);
	assert.equal((await get(e, 1)).note, "ที่มา https://other.com");
	await webhook(
		e,
		{
			update_id: 4,
			callback_query: { id: "c", from, message: { chat }, data: "fav:1:1" },
		},
		send,
	);
	assert.equal((await get(e, 1)).favorite, 0);
});
test("database failure allows same webhook to retry, Telegram failure keeps save", async () => {
	const e = await fixture(),
		message = {
			from: { id: 123 },
			chat: { type: "private", id: 123 },
			text: "https://github.com",
		};
	const run = () =>
		webhook(e, { update_id: 1, message }, async () => {
			throw new Delivery("unknown");
		});
	await sql(
		e,
		"CREATE TRIGGER unavailable BEFORE INSERT ON jobs BEGIN SELECT RAISE(ABORT,'fixture'); END",
	).run();
	await assert.rejects(run());
	await sql(e, "DROP TRIGGER unavailable").run();
	await run();
	await run();
	assert.equal((await list(e, {})).length, 1);
});

test("D2 Telegram search keeps the ranked cursor inside its page context", async () => {
	const { e, msg, click, buttons } = await chatFixture();
	await save(e, 2, {
		urls: Array.from({ length: 10 }, (_, n) => "https://example.test/" + n),
		note: "อ่าน dev",
		tags: [],
		skipped: 0,
	});
	await msg(3, { text: "/search DEV" });
	assert.equal(buttons()[0], "show:1:1");
	const next = buttons().at(-1) ?? "";
	assert.match(next, /^next:[^:]+$/);
	await click(4, next);
	assert.deepEqual(buttons(), ["show:2:1"]);
});

test("D2 an unexpired V1 search continues in original id order across the upgrade", async () => {
	const { e, click, buttons } = await chatFixture();
	await save(e, 2, {
		urls: Array.from({ length: 10 }, (_, n) => "https://example.test/" + n),
		note: "อ่าน dev",
		tags: [],
		skipped: 0,
	});
	await sql(
		e,
		"INSERT INTO settings(owner_id,conversation,ttl) VALUES(?,?,?)",
		"123",
		JSON.stringify({
			ref: "oldsearch",
			filter: { view: "search", q: "dev", page: 2 },
		}),
		Date.now() + 600000,
	).run();
	await click(3, "next:oldsearch");
	assert.deepEqual(buttons(), ["show:1:1"]);
});
