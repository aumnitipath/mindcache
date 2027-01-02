import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { all, sql } from "../api/database/db";
import { webhook } from "../api/integrations/telegram/bot";
import { telegram, type Button } from "../api/integrations/telegram/transport";
import { describeAll, enrich } from "../api/jobs/metadata";
import { drain } from "../api/jobs/queue";
import { get } from "../api/modules/bookmarks/queries";
import { ensureFolder, folders } from "../api/modules/folders/tree";
import { fixture } from "./db";

const chat = { id: 123, type: "private" };
const from = { id: 123 };
type Sent = {
	method?: string;
	text: string;
	message_id?: number;
	reply_markup?: { inline_keyboard: Button[][] };
};
async function bot(t: TestContext, rejectEdit = false) {
	const e = await fixture();
	const calls: Sent[] = [];
	t.mock.method(
		globalThis,
		"fetch",
		async (input: string, init: RequestInit) => {
			const u = new URL(input);
			if (u.hostname === "cloudflare-dns.com")
				return Response.json({
					Status: 0,
					Answer: [{ type: 1, data: "8.8.8.8" }],
				});
			if (u.hostname === "garden.com")
				return new Response(
					'<title>สวนในคอนโด</title><meta name="description" content="วิธีดูแลต้นไม้ในห้อง">',
					{ headers: { "content-type": "text/html" } },
				);
			assert.equal(u.hostname, "api.telegram.org");
			const method = u.pathname.split("/").at(-1);
			calls.push({ ...JSON.parse(String(init.body)), method });
			if (rejectEdit && method === "editMessageText")
				return Response.json({ ok: false, error_code: 400 }, { status: 400 });
			return Response.json({ ok: true, result: { message_id: 55 } });
		},
	);
	let update = 0;
	const run = (data: object) =>
		webhook(e, { update_id: ++update, ...data }, telegram(e));
	return {
		e,
		calls,
		message: (text: string) => run({ message: { text, chat, from } }),
		click: (data: string) =>
			run({
				callback_query: {
					id: "1",
					data,
					from,
					message: { chat, message_id: 77 },
				},
			}),
		buttons: () => calls.at(-1)?.reply_markup?.inline_keyboard.flat() ?? [],
	};
}

test("a quick folder is created on the first tap and reused afterwards", async (t) => {
	const { e, message, click, buttons } = await bot(t);
	await message("https://example.org/1");
	assert.equal((await folders(e)).length, 1);
	const health = buttons().find((b) => b.text.endsWith("สุขภาพ"));
	assert.equal(health?.callback_data, "quick:1:1:1");
	await click("quick:1:1:1");
	assert.equal((await get(e, 1)).folder, "สุขภาพ");
	await message("https://example.org/2");
	assert.equal(buttons().filter((b) => b.text.endsWith("สุขภาพ")).length, 1);
	await click("quick:2:1:1");
	assert.equal((await get(e, 2)).folder_id, (await get(e, 1)).folder_id);
	assert.equal((await folders(e)).length, 2);
});

test("a quick folder reuses a name in another case and bad taps write nothing", async (t) => {
	const { e, message, click, buttons } = await bot(t);
	const ai = await ensureFolder(e, ["ai"]);
	await message("https://example.org/1");
	assert.ok(!buttons().some((b) => b.text === "🤖 AI"));
	for (const data of [
		"quick:1:1:99",
		"quick:1:1:0",
		"quick:1:1",
		"quick:1:1:1:1",
		"quick:1:9:1",
	]) {
		await click(data);
		assert.equal((await get(e, 1)).version, 1, data);
	}
	assert.equal((await folders(e)).length, 2);
	await click("quick:1:1:5");
	assert.equal((await get(e, 1)).folder_id, ai);
});

test("the sent card gains the page title and description in place", async (t) => {
	const { e, calls, message, buttons } = await bot(t);
	e.FETCH_ALLOWLIST = "*";
	await message("https://garden.com/1");
	await drain(e);
	const card = calls.at(-1);
	assert.equal(card?.method, "editMessageText");
	assert.equal(card?.message_id, 55);
	assert.match(card?.text ?? "", /สวนในคอนโด[\s\S]*วิธีดูแลต้นไม้ในห้อง/);
	const row = await get(e, 1);
	assert.equal(row.description, "วิธีดูแลต้นไม้ในห้อง");
	// The refreshed buttons must carry the version that the page read produced.
	assert.ok(buttons().some((b) => b.callback_data === `read:1:${row.version}`));
});

test("a card that cannot be edited still keeps the page data once", async (t) => {
	const { e, calls, message } = await bot(t, true);
	e.FETCH_ALLOWLIST = "garden.com";
	await message("https://garden.com/1");
	await drain(e);
	assert.equal((await get(e, 1)).title, "สวนในคอนโด");
	assert.equal(calls.filter((c) => c.method === "sendMessage").length, 1);
	assert.equal(await sql(e, "SELECT state FROM jobs").first("state"), "done");
});

test("/describe queues only older links without page data, spread over time", async (t) => {
	const { e, calls, message } = await bot(t);
	for (const n of [1, 2, 3, 4]) await message("https://garden.com/" + n);
	await drain(e, telegram(e), Date.now(), 4);
	await message("/describe");
	assert.match(calls.at(-1)?.text ?? "", /FETCH_ALLOWLIST/);
	e.FETCH_ALLOWLIST = "garden.com";
	await enrich(e, 1, async () => ({ text: "<title>อ่านแล้ว</title>" }));
	await sql(e, "UPDATE bookmarks SET deleted_at=1 WHERE id=2").run();
	assert.match(await describeAll(e, 90, 1000), / 2 ลิงก์/);
	assert.match(await describeAll(e, 91, 1000), /ไม่มีลิงก์/);
	assert.deepEqual(
		await all(
			e,
			"SELECT json_extract(payload,'$.id') id,due FROM jobs WHERE state='pending' ORDER BY due",
		),
		[
			{ id: 4, due: 1000 },
			{ id: 3, due: 301000 },
		],
	);
});
