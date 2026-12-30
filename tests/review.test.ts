import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./db";
import { signed } from "./signed";
import { login } from "../api/middleware/auth";
import { job, sql } from "../api/database/db";
import { readImport } from "../web/features/settings/import";
import { drain } from "../api/jobs/queue";
import { Delivery } from "../api/integrations/telegram/transport";
import { save } from "../api/modules/bookmarks/writes";
import { cron } from "../api/modules/automation/automation";
test("reload after 6 minutes uses proof and keeps original expiry", async (t) => {
	const e = await fixture(),
		now = Date.now(),
		raw = signed();
	const first = await login(e, raw);
	t.mock.method(Date, "now", () => now + 360000);
	await assert.rejects(login(e, raw));
	const next = await login(e, raw, first.cookie);
	await assert.rejects(login(e, raw, first.cookie));
	t.mock.method(Date, "now", () => now + 1900000);
	await assert.rejects(login(e, raw, next.cookie));
});
test("report invalid JSON items independently", () => {
	assert.equal(
		readImport(
			JSON.stringify({
				version: 1,
				items: [{ original_url: "https://good.com" }],
			}),
		).invalid,
		1,
	);
});
test("independent export parts on unknown and 429", async () => {
	const e = await fixture();
	await save(e, 1, { urls: ["https://a.com"], tags: [], note: "", skipped: 0 });
	await job(e, "export:1", "export", { part: 1 }).run();
	const files: string[] = [];
	const send = async (
		_text: string,
		_keys?: unknown,
		_cb?: string,
		file?: string,
	) => {
		if (!file) {
			assert.equal(_text, "ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่");
			return;
		}
		files.push(file);
		if (files.length === 1) throw new Delivery("unknown");
		if (files.length === 2) throw new Delivery("retry:60");
	};
	const now = Date.now();
	await drain(e, send, now, 5);
	await drain(e, send, now + 300000, 5);
	const run = await sql(e, "SELECT run_id FROM export_runs").first("run_id");
	assert.ok(run);
	assert.deepEqual(files, [
		`mindcache-${run}-1.json`,
		`mindcache-${run}-1.csv`,
		`mindcache-${run}-1.csv`,
	]);
	assert.equal(
		await sql(e, "SELECT status FROM export_runs").first("status"),
		"unknown",
	);
});
test("waiting occurrences do not starve other reminders", async () => {
	const e = await fixture();
	await save(e, 1, { urls: ["https://a.com"], tags: [], note: "", skipped: 0 });
	for (let id = 1; id <= 4; id++) {
		await sql(
			e,
			"INSERT INTO reminders(owner_id,bookmark_id,due) VALUES(?,?,?)",
			"123",
			1,
			id,
		).run();
		if (id < 4)
			await sql(
				e,
				"INSERT INTO delivery_log(occurrence,owner_id,status,lease) VALUES(?,'123','retry',900000)",
				"123:remind:" + id + ":1",
			).run();
	}
	let calls = 0;
	await cron(
		e,
		async () => {
			calls++;
		},
		300000,
	);
	assert.equal(calls, 1);
});
