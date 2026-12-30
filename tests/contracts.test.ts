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

test("A routes enforce authentication, same origin, limits and privacy", async () => {
	const e = await fixture();
	const origin = e.PUBLIC_BASE_URL;
	const login = await app.request(
		origin + "/api/session",
		{ method: "POST", headers: { origin }, body: signed() },
		e,
	);
	const { token } = (await login.json()) as { token: string };
	const headers = { authorization: "Bearer " + token, origin };
	for (const path of ["bookmarks/bulk", "bookmarks?paged=1", "export?part=1"]) {
		const url = origin + "/api/" + path,
			method = path === "bookmarks/bulk" ? "POST" : "GET";
		assert.equal(
			(await app.request(url, { method, headers: { origin } }, e)).status,
			401,
		);
		assert.equal(
			(
				await app.request(
					url,
					{ method, headers: { ...headers, origin: "https://wrong.example" } },
					e,
				)
			).status,
			403,
		);
		const response = await app.request(
			url,
			{ method, headers, body: method === "POST" ? "{" : undefined },
			e,
		);
		assert.equal(response.status, method === "GET" ? 200 : 409);
		assert.equal(response.headers.get("Cache-Control"), "no-store");
	}
	for (const body of [
		"null",
		JSON.stringify({ items: [1], patch: { is_read: 1 } }),
		" ".repeat(131073),
	])
		assert.equal(
			(
				await app.request(
					origin + "/api/bookmarks/bulk",
					{ method: "POST", body, headers },
					e,
				)
			).status,
			409,
		);
	const res = await app.request(origin + "/api/settings", { headers }, e);
	const settings = (await res.json()) as {
		ai: string;
		aiState: { enabled: boolean; auto: boolean };
	};
	assert.match(settings.ai, /enabled=false/);
	assert.equal(settings.aiState.enabled, false);
	assert.equal(settings.aiState.auto, false);
});
