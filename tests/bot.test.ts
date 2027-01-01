import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./db";
import { parse } from "../api/url";
import { canonical, sensitive } from "../shared/url";
import { save, edit, merge } from "../api/modules/bookmarks/writes";
import { list } from "../api/modules/bookmarks/queries";
import { backup } from "../api/modules/bookmarks/backup";
import { webhook } from "../api/integrations/telegram/bot";
import { permitted, publicFetch } from "../api/fetch";
// %A1%D2 is Thai text in TIS-620, still used in the URLs of older Thai sites.
const undecodable = [
	"https://example.com/100%",
	"https://example.com/50%-off",
	"https://example.com/%A1%D2%C3",
	"https://example.com/?%A1=1",
];
test("URLs with percent signs outside UTF-8 keep their exact identity", () => {
	for (const raw of undecodable) {
		assert.equal(canonical(raw), raw);
		const parsed = parse({ text: raw });
		assert.deepEqual([parsed.urls, parsed.rejected], [[raw], 0]);
	}
	assert.equal(
		canonical("https://EXAMPLE.com/%A1?utm_source=x&%A1=1&%75tm_medium=y"),
		"https://example.com/%A1?%A1=1",
	);
});
test("an undecodable byte cannot hide a sensitive path from the fetch policy", () => {
	assert.equal(permitted("https://a.com/50%-off", "a.com").hostname, "a.com");
	for (const path of ["/%A1/%74oken/x", "/%A1%2Ftoken/x", "/%/%2Fprivate%2Fx"])
		assert.equal(sensitive(new URL("https://a.com" + path)), true, path);
	assert.throws(() => permitted("https://a.com/%A1/%74oken/x", "a.com"));
});
test("canonical and caption UTF16", () => {
	assert.equal(
		canonical("HTTPS://EXAMPLE.com:443/A?z=3&utm_x=a&a=2&a=1#B"),
		"https://example.com/A?z=3&a=2&a=1#B",
	);
	assert.equal(
		canonical("https://a.com/?utm_x=2&sig=z"),
		"https://a.com/?utm_x=2&sig=z",
	);
	const p = parse({
		caption: "🍋 เว็บ #ไทย #dev",
		caption_entities: [
			{ type: "text_link", offset: 3, length: 3, url: "https://t.co/aa" },
		],
	});
	assert.deepEqual(p.tags, ["ไทย", "dev"]);
	assert.equal(p.urls[0], "https://t.co/aa");
	assert.equal(
		parse({
			text: Array.from({ length: 7 }, (_, i) => "https://a.com/" + i).join(" "),
		}).skipped,
		2,
	);
});
test("D1 concurrent updates, Thai wildcard, restore, stale version", async () => {
	const e = await fixture();
	const p = parse({ text: "https://github.com/a สวัสดี% #ไทย" });
	await Promise.all([1, 2, 1].map((id) => save(e, id, p)));
	const rows = await list(e, { q: "ดี%" });
	assert.equal(rows.length, 1);
	assert.equal((await list(e, { q: "_" })).length, 0);
	assert.equal(rows[0].folder, "Development");
	assert.equal((await list(e, { q: "ไทย" })).length, 1);
	await edit(e, rows[0], { note: "ใหม่", favorite: 1 });
	await assert.rejects(edit(e, rows[0], { note: "เก่า" }));
	await save(e, 3, p);
	const data = await backup(e);
	const dest = await fixture();
	await merge(dest, data.items, false);
	assert.equal((await list(dest, {})).length, 0);
	await merge(dest, data.items, true);
	assert.equal((await list(dest, {}))[0].note, "ใหม่");
	assert.equal((await list(dest, {}))[0].favorite, 1);
});
test("wrong actor and forged callbacks cannot send or write", async () => {
	const e = await fixture();
	let calls = 0;
	const message = {
		chat: { id: 123, type: "private" },
		from: { id: 124 },
		text: "https://a.com",
	};
	for (const update of [
		{ message },
		{
			callback_query: {
				from: message.from,
				message,
				id: "x",
				data: "delete:1:1",
			},
		},
	]) {
		await webhook(e, { update_id: 1, ...update }, async () => {
			calls++;
		});
	}
	assert.equal(calls, 0);
	assert.deepEqual(await list(e, {}), []);
});
test("fetch rejects dangerous targets and times out", async () => {
	for (const s of [
		"127.0.0.1",
		"localhost",
		"10.0.0.1",
		"test.internal",
		"x.com/?token=1",
		"x.com:8443",
	]) {
		await assert.rejects(
			publicFetch("https://" + s, s, {}, async () => {
				assert.fail();
			}),
		);
	}
	await assert.rejects(
		publicFetch(
			"https://x.com",
			"x.com",
			{},
			async () => new Promise(() => {}),
			15,
		),
		/timeout/,
	);
});
