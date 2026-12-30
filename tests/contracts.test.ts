import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./db";
import { signed } from "./signed";
import worker, { app } from "../api/index";
import { backup } from "../api/modules/bookmarks/backup";
import { edit, merge } from "../api/modules/bookmarks/writes";
import { get, list } from "../api/modules/bookmarks/queries";

test("Worker mount, protected JSON, strict cookie and native endpoint isolation", async () => {
	const e = await fixture();
	const origin = e.PUBLIC_BASE_URL;
	assert.equal(worker.fetch, app.fetch);
	assert.equal(typeof worker.scheduled, "function");
	assert.deepEqual(await (await app.request("/healthz")).json(), { ok: true });
	const login = await app.request(
		origin + "/api/session",
		{ method: "POST", headers: { origin }, body: signed() },
		e,
	);
	assert.equal(login.status, 200);
	assert.match(
		login.headers.get("set-cookie") ?? "",
		/^__Host-mc=[a-f0-9-]+; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=1800$/,
	);
	const data = (await login.json()) as { token: string };
	assert.deepEqual(Object.keys(data), ["token"]);
	const result = await app.request(
		origin + "/api/bookmarks",
		{ headers: { authorization: "Bearer " + data.token } },
		e,
	);
	assert.equal(result.headers.get("cache-control"), "no-store");
	assert.equal(result.headers.get("x-content-type-options"), "nosniff");
	assert.deepEqual(await result.json(), []);
	assert.equal(
		(
			await app.request(
				origin + "/telegram/webhook",
				{ method: "POST", body: "{" },
				e,
			)
		).status,
		403,
	);
	assert.equal(
		(
			await app.request(
				origin + "/api/shortcut/save",
				{ method: "POST", body: "{}" },
				e,
			)
		).status,
		401,
	);
});
test("v1 round trip, trash/restore version and stale relation rollback", async () => {
	const e = await fixture();
	const item = {
		original_url: "https://example.org/a",
		title: "ไทย",
		path: ["แรก", "ลูก"],
		note: "📌",
		tags: ["ทดสอบ"],
		favorite: 1,
		is_read: 0,
		created_at: 1700000000000,
		deleted_at: null,
		summary: "สรุป",
	};
	assert.equal(await merge(e, [item], true), 1);
	const row = await get(e, 1);
	const trashed = await edit(e, row, { deleted_at: 1700000000001 });
	assert.equal((await list(e, {})).length, 0);
	assert.deepEqual(await list(e, { view: "trash" }), [trashed]);
	await assert.rejects(edit(e, row, { tags: ["ผิด"] }));
	assert.deepEqual(await edit(e, trashed, { deleted_at: null }), {
		...row,
		version: row.version + 2,
	});
	const data = await backup(e);
	assert.deepEqual(data, { version: 1, items: [item], next: null });
	assert.equal(await merge(e, data.items, true), 0);
	assert.deepEqual(
		(await e.DB.prepare("PRAGMA foreign_key_check").all()).results,
		[],
	);
});
