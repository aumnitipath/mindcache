import assert from "node:assert/strict";
import test from "node:test";
import { fixture, migrate, migrations } from "./db";
import {
	linkStatus,
	automation,
	clock,
	cron,
	feedItems,
	ingest,
	nextSunday,
} from "../api/modules/automation/automation";
import { get } from "../api/modules/bookmarks/queries";
import { save } from "../api/modules/bookmarks/writes";
import { sql } from "../api/database/db";
import { Delivery } from "../api/integrations/telegram/transport";
const now = Date.parse("2027-01-31T16:55:00Z");
test("Bangkok rounding and weekly schedule", () => {
	assert.equal(clock("2027-01-31 23:59"), now + 300000);
	assert.equal(nextSunday(now), Date.parse("2027-02-07T12:00:00Z"));
	assert.throws(() => clock("2027-02-30 00:00"));
});
test("upgrade, downtime, duplicate cron and 429, trash restore", async () => {
	const e = await fixture(1);
	await save(e, 4, {
		urls: ["https://a.com"],
		tags: [],
		note: "เก่า",
		skipped: 0,
	});
	await migrate(e.DB, migrations.slice(1));
	assert.equal((await get(e, 1)).note, "เก่า");
	let attempts = 0;
	const send = async () => {
		attempts++;
		if (attempts === 1) throw new Delivery("retry:60");
	};
	await automation(e, "/remind", "1 2027-02-01 00:00", async () => {}, now);
	await Promise.all([cron(e, send, now + 900000), cron(e, send, now + 900000)]);
	assert.equal(attempts, 1);
	await cron(e, send, now + 1800000);
	await cron(e, send, now + 1800000);
	assert.equal(attempts, 2);
	await automation(e, "/expire", "1 2027-02-02", async () => {}, now);
	await cron(e, send, now + 2 * 86400000);
	assert.ok((await get(e, 1)).deleted_at);
	await automation(e, "/restore", "1", async () => {}, now);
	assert.equal((await get(e, 1)).deleted_at, null);
	assert.equal(await sql(e, "SELECT count(*) n FROM ai_usage").first("n"), 0);
});
test("interrupted send cannot block future reminders or cause redelivery", async () => {
	const e = await fixture();
	await save(e, 1, { urls: ["https://a.com"], note: "", skipped: 0, tags: [] });
	await automation(e, "/remind", "1 2027-02-01 00:00", async () => {}, now);
	await sql(
		e,
		"INSERT INTO delivery_log(occurrence,owner_id,status,updated,lease,attempts) VALUES('123:remind:1:1','123','sending',0,0,1)",
	).run();
	let sent = 0;
	await cron(
		e,
		async () => {
			sent++;
		},
		now + 900000,
	);
	assert.equal(sent, 0);
	assert.equal(await sql(e, "SELECT count(*) n FROM reminders").first("n"), 0);
	assert.equal(
		await sql(e, "SELECT status FROM delivery_log").first("status"),
		"unknown",
	);
	assert.match(linkStatus(410, 1).label, /ซ้ำ/);
	assert.equal(linkStatus(429, 1).misses, 0);
});
test("RSS baseline, Atom GUID, XML entities and repeated items", async () => {
	const e = await fixture();
	e.FETCH_ALLOWLIST = "good.com";
	const xml =
		"<rss><channel><item><link>https://good.com/1</link><guid>A</guid></item></channel></rss>";
	assert.throws(() =>
		feedItems('<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///x">]>' + xml),
	);
	await automation(
		e,
		"/rss",
		"add https://good.com/rss Inbox",
		async () => {},
		now,
	);
	assert.equal(await ingest(e, 1, xml), 0);
	const atom =
		'<feed><entry><id>B</id><link href="https://good.com/2"/></entry></feed>';
	assert.equal(await ingest(e, 1, atom), 1);
	assert.equal(await ingest(e, 1, atom), 0);
	assert.equal(await ingest(e, 1, xml), 0);
});
