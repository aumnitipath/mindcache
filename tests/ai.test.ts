import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./db";
import { aiCommand, suggest } from "../api/modules/ai/ai";
import { save } from "../api/modules/bookmarks/writes";
import { sql } from "../api/database/db";
test("AI fail closed and atomic budget", async () => {
	const e = await fixture();
	const rows = await save(e, 5, {
		urls: ["https://a.com/1", "https://a.com/2"],
		tags: [],
		note: "private",
		skipped: 0,
	});
	await sql(
		e,
		"UPDATE bookmarks SET public_title='สวัสดี'||id,description='ทดสอบ'",
	).run();
	let calls = 0;
	const mock = async () => {
		calls++;
		throw Error("timeout");
	};
	Object.assign(e, {
		AI_LIVE: "true",
		AI_PROVIDER: "openai",
		AI_MODEL: "gpt-5.6-luna",
		OPENAI_API_KEY: "fake",
		ALLOW_OPENAI: "true",
		OPENAI_MONTHLY_CAP_USD: "1",
		OPENAI_TOTAL_CAP_USD: "1",
		OPENAI_STOP_AT: "2027-01-15T00:00:00Z",
		AI_DAILY_CALLS: "1",
	});
	const now = Date.parse("2026-12-28T00:00:00Z");
	const task = (n: number) =>
		suggest(e, rows[n].row.id, crypto.randomUUID(), false, now, mock);
	await task(0);
	await aiCommand(e, "on", now);
	for (const key of [
		"OPENAI_API_KEY",
		"OPENAI_TOTAL_CAP_USD",
		"OPENAI_MONTHLY_CAP_USD",
		"OPENAI_STOP_AT",
		"AI_DAILY_CALLS",
	] as const) {
		const before = e[key];
		Object.assign(e, {
			[key]: key === "OPENAI_STOP_AT" ? "2020-01-01T00:00:00Z" : "",
		});
		await task(0);
		Object.assign(e, { [key]: before });
	}
	await aiCommand(e, "off", now);
	await task(1);
	assert.equal(calls, 0);
	await aiCommand(e, "on", now);
	await Promise.all([task(0), task(1)]);
	assert.equal(calls, 1);
	await task(0);
	assert.equal(calls, 1);
});
