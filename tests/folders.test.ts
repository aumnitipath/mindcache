import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { webhook } from "../api/integrations/telegram/bot";
import {
	isCallbackData,
	telegram,
	type Button,
} from "../api/integrations/telegram/transport";
import { ensureFolder } from "../api/modules/folders/tree";
import { get } from "../api/modules/bookmarks/queries";
import { saveShortcut } from "../api/modules/bookmarks/writes";
import { enrich } from "../api/jobs/metadata";
import { parse } from "../api/url";
import { type Env, hash, sql } from "../api/database/db";
import { fixture } from "./db";

const chat = { id: 123, type: "private" };
const from = { id: 123 };
type Sent = {
	method: string;
	text?: string;
	reply_markup?: { inline_keyboard: Button[][] };
};
async function bot(t: TestContext) {
	const e = await fixture();
	const calls: Sent[] = [];
	t.mock.method(
		globalThis,
		"fetch",
		async (input: string, req: RequestInit) => {
			calls.push({
				...JSON.parse(String(req.body)),
				method: new URL(input).pathname.split("/").at(-1),
			});
			return Response.json({ ok: true });
		},
	);
	let update = 0;
	const run = (env: Env, data: object) =>
		webhook(env, { update_id: ++update, ...data }, telegram(env));
	return {
		e,
		calls,
		message: (text: string, env = e) =>
			run(env, { message: { text, chat, from } }),
		click: (data: string) =>
			run(e, {
				callback_query: {
					id: "1",
					data,
					from,
					message: { chat, message_id: 77 },
				},
			}),
		moves: () =>
			(calls.at(-1)?.reply_markup?.inline_keyboard.flat() ?? []).filter((b) =>
				b.callback_data?.startsWith("move:"),
			),
	};
}
const locked = (e: Env, id: number) =>
	sql(e, "SELECT folder_locked n FROM bookmarks WHERE id=?", id).first("n");

test("a hashtag matching a folder name files the saved link there", async (t) => {
	const { e, message } = await bot(t);
	await ensureFolder(e, ["Claude"]);
	await ensureFolder(e, ["เกม", "FM 2027"]);
	await ensureFolder(e, ["อาหารไทย"]);
	const expected = [
		["https://example.org/1 #claude", "Claude"],
		["https://example.org/2 #fm_2027", "FM 2027"],
		["https://example.org/3 #อาหารไทย", "อาหารไทย"],
		["https://example.org/4 #อื่น #อาหารไทย #claude", "อาหารไทย"],
		["https://github.com/example #claude", "Claude"],
		["https://example.org/5 #claudes", "Inbox"],
		["https://example.org/6 claude", "Inbox"],
	];
	for (const [i, [text, folder]] of expected.entries()) {
		await message(text);
		const row = await get(e, i + 1);
		assert.equal(row.folder, folder, text);
		assert.equal(row.version, 1);
		assert.equal(await locked(e, row.id), folder === "Inbox" ? 0 : 1, text);
	}
	assert.deepEqual((await get(e, 1)).tags, ["claude"]);
});

test("a folder name shared by two levels prefers the top level and the owner's own", async (t) => {
	const { e, message } = await bot(t);
	await sql(e, "INSERT INTO folders(owner_id,name) VALUES('999','Secret')").run();
	const child = await ensureFolder(e, ["งาน", "AI"]);
	const top = await ensureFolder(e, ["AI"]);
	assert.ok(child < top);
	await message("https://example.org/1 #ai");
	await message("https://example.org/2 #secret");
	assert.equal((await get(e, 1)).folder_id, top);
	assert.equal((await get(e, 2)).folder, "Inbox");
});

test("a hashtag folder survives metadata and a repeated link keeps its folder", async (t) => {
	const { e, message } = await bot(t);
	await ensureFolder(e, ["Claude"]);
	await ensureFolder(e, ["AI"]);
	await message("https://example.org/1 #claude");
	e.FETCH_ALLOWLIST = "example.org";
	await enrich(e, 1, async () => ({ text: "<title>ข่าว news</title>" }));
	assert.equal((await get(e, 1)).folder, "Claude");
	assert.equal((await get(e, 1)).title, "ข่าว news");
	await message("https://example.org/1 #ai");
	assert.equal((await get(e, 1)).folder, "Claude");
});

test("the iPhone share files links and plain text by hashtag", async () => {
	const e = await fixture();
	await ensureFolder(e, ["Claude"]);
	const digest = await hash("fixture-token");
	await sql(
		e,
		"INSERT INTO shortcut_tokens(user_id,token_hash,scope,created_at,expires_at) VALUES('123',?,'shortcut:save',0,?)",
		digest,
		Date.now() + 60000,
	).run();
	for (const text of ["https://example.org/1 #claude", "จดไว้ #Claude"]) {
		const [saved] = await saveShortcut(e, parse({ text }), text, digest);
		assert.equal(saved.row.folder, "Claude", text);
	}
});

test("an Inbox card offers folders and one tap files the bookmark in place", async (t) => {
	const { e, calls, message, click, moves } = await bot(t);
	const claude = await ensureFolder(e, ["Claude"]);
	await message("https://example.org/1");
	assert.deepEqual(moves(), [
		{ text: "📁 Claude", callback_data: `move:1:1:${claude}` },
	]);
	await click("fav:1:1");
	assert.equal(moves()[0].callback_data, `move:1:2:${claude}`);
	await click("more:1:2");
	assert.deepEqual(moves(), []);
	await click("back:1:2");
	assert.equal(moves().length, 1);
	await click(`move:1:2:${claude}`);
	assert.equal(calls.at(-1)?.method, "editMessageText");
	assert.match(calls.at(-1)?.text ?? "", /จัดหมวดแล้ว[\s\S]*Claude/);
	assert.deepEqual(moves(), []);
	const row = await get(e, 1);
	assert.deepEqual([row.folder, row.version], ["Claude", 3]);
	assert.equal(await locked(e, 1), 1);
	await message("https://github.com/example");
	assert.deepEqual(moves(), []);
});

test("folder buttons are limited to six and start with the folders used last", async (t) => {
	const { e, message, moves } = await bot(t);
	for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) await ensureFolder(e, ["ห" + n]);
	await message("https://example.org/1 #ห8");
	await message("https://example.org/2 #ห5");
	await message("https://example.org/3");
	assert.deepEqual(
		moves().map((b) => b.text.slice(3)),
		["ห5", "ห8", "ห1", "ห2", "ห3", "ห4"],
	);
	assert.ok(moves().every((b) => isCallbackData(b.callback_data)));
});

test("stale, foreign and malformed folder taps write nothing", async (t) => {
	const { e, calls, message, click } = await bot(t);
	const claude = await ensureFolder(e, ["Claude"]);
	const foreign = await sql(
		e,
		"INSERT INTO folders(owner_id,name) VALUES('999','Secret') RETURNING id",
	).first("id");
	await message("https://example.org/1");
	for (const data of [
		`move:1:2:${claude}`,
		`move:1:1:${foreign}`,
		"move:1:1:999",
		"move:1:1",
		"move:1:1:x",
		`move:1:1:${claude}:1`,
		`fav:1:1:${claude}`,
	]) {
		await click(data);
		const row = await get(e, 1);
		assert.deepEqual([row.folder, row.version], ["Inbox", 1], data);
	}
	assert.doesNotMatch(JSON.stringify(calls), /Secret/);
});

test("a failed folder lookup never hides the save confirmation", async (t) => {
	const { e, calls, message } = await bot(t);
	await ensureFolder(e, ["Claude"]);
	const DB = new Proxy(e.DB, {
		get(target, key) {
			if (key !== "prepare") return Reflect.get(target, key).bind(target);
			return (query: string) => {
				if (/FROM folders f WHERE/.test(query)) throw Error("D1 down");
				return target.prepare(query);
			};
		},
	});
	await message("https://example.org/1", { ...e, DB });
	assert.match(calls.at(-1)?.text ?? "", /บันทึกแล้ว · #1/);
	assert.equal((await get(e, 1)).folder, "Inbox");
});
