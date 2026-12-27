import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./db";
import { webhook } from "../api/bot";
import { sql } from "../api/db";
import { get, list } from "../api/bookmarks";
import { Delivery } from "../api/telegram";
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
