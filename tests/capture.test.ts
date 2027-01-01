import assert from "node:assert/strict";
import { test } from "node:test";
import { sql } from "../api/database/db";
import { app } from "../api/index";
import { login } from "../api/middleware/auth";
import { enrich } from "../api/jobs/metadata";
import { get } from "../api/modules/bookmarks/queries";
import { backup } from "../api/modules/bookmarks/backup";
import { readImport } from "../web/features/settings/import";
import { fixture } from "./db";
import { edit, merge } from "../api/modules/bookmarks/writes";
import { ensureFolder } from "../api/modules/folders/tree";
import { library } from "./library-api";
import { signed } from "./signed";

const url = "https://example.org/อ่าน";

test("quick capture races canonical URLs without touching import, Telegram or existing data", async () => {
	const { e, request } = await library();
	const responses = await Promise.all(
		["หนึ่ง", "สอง"].map((note) =>
			request("bookmarks", {
				url: url + "?utm_source=" + note,
				note: " " + note + " ",
				tags: [" ไทย ", "ไทย", note],
			}),
		),
	);
	assert.deepEqual(responses.map((r) => r.status).sort(), [200, 201]);
	const winner = responses[0].status === 201 ? "หนึ่ง" : "สอง";
	for (const r of responses) {
		assert.equal(r.headers.get("cache-control"), "no-store");
		assert.deepEqual(await r.json(), {
			status: r.status === 201 ? "added" : "duplicate",
			id: 1,
			version: 1,
		});
	}
	const row = await get(e, 1);
	assert.equal(row.note, winner);
	assert.equal(row.original_url, url + "?utm_source=" + winner);
	assert.deepEqual(row.tags.sort(), [winner, "ไทย"].sort());
	assert.equal(row.title, "example.org");
	assert.equal(row.source, "rule");
	assert.equal(row.folder, "Inbox");
	assert.equal(row.capture_source, null);
	const trashed = await edit(e, row, { deleted_at: Date.now() });
	const retry = await request("bookmarks", { url, note: "ใหม่", tags: ["ใหม่"] });
	assert.equal(retry.status, 200);
	assert.deepEqual(await retry.json(), {
		status: "trashed",
		id: 1,
		version: 2,
	});
	assert.deepEqual(await get(e, 1), trashed);
	assert.deepEqual(
		await sql(
			e,
			`SELECT (SELECT count(*) FROM bookmarks) b,
			(SELECT count(*) FROM tags) t, (SELECT count(*) FROM previews) p,
			(SELECT count(*) FROM processed_updates) u, (SELECT count(*) FROM jobs) j`,
		).first(),
		{ b: 1, t: 2, p: 0, u: 0, j: 0 },
	);
});

test("capture validates fields, bytes and owner even for a duplicate", async () => {
	const { e, request, add } = await library();
	await sql(e, "INSERT INTO folders(owner_id,name) VALUES('999','อื่น')").run();
	for (const input of [
		[],
		{},
		{ url: null },
		{ url: "javascript:void(0)" },
		{ url: "https://user@example.org" },
		{ url: "https://invalid:port" },
		{ url: url.padEnd(2049, "x") },
		{ url, note: null },
		{ url, note: "ผิด\0รูป" },
		{ url, tags: ["\ud800"] },
		{ url, note: "ก".repeat(1501) },
		{ url, tags: "ไทย" },
		{ url, tags: [1] },
		{ url, tags: ["a".repeat(41)] },
		{ url, tags: Array(21).fill("ไทย") },
		{ url, folder_id: "1" },
		{ url, folder_id: 0 },
		{ url, folder_id: 1 },
		{ url, folder_id: 999 },
		{ url, title: "ไม่รองรับ" },
		{ url, update_id: 42 },
		{ url, owner_id: "999" },
		{ url, deleted_at: 1 },
	]) {
		const response = await request("bookmarks", input);
		assert.equal(response.status, 409);
		assert.deepEqual(await response.json(), { error: "ทำรายการไม่สำเร็จ" });
	}
	assert.equal(await sql(e, "SELECT count(*) n FROM folders").first("n"), 1);
	assert.equal(await sql(e, "SELECT count(*) n FROM bookmarks").first("n"), 0);
	const max = {
		url: url.padEnd(2048, "x"),
		note: "ก".repeat(1500),
		tags: Array(20).fill("x".repeat(40)),
	};
	assert.equal((await request("bookmarks", max)).status, 201);
	await add(10);
	const duplicate = { url: "https://example.org/10" };
	assert.equal(
		(await request("bookmarks", { ...duplicate, folder_id: 1 })).status,
		409,
	);
	assert.deepEqual(await (await request("bookmarks", duplicate)).json(), {
		status: "duplicate",
		id: 2,
		version: 1,
	});
	assert.equal((await get(e, 2)).note, "เก่า");
});

test("capture uses the browser session and rejects revocation during upload", async () => {
	const { e } = await library();
	const origin = e.PUBLIC_BASE_URL;
	const { token } = await login(e, signed());
	const authorization = "Bearer " + token;
	const post = (
		headers: Record<string, string>,
		body: BodyInit = JSON.stringify({ url }),
	) =>
		app.request(
			origin + "/api/bookmarks",
			{ method: "POST", headers, body },
			e,
		);
	assert.equal((await post({ authorization })).status, 403);
	assert.equal(
		(await post({ origin: "https://other.example", authorization })).status,
		403,
	);
	assert.equal((await post({ origin })).status, 401);
	assert.equal(
		(await post({ origin, authorization: "Bearer mcsc_" + "0".repeat(64) }))
			.status,
		401,
	);
	const headers = { origin, authorization };
	assert.equal((await post(headers, "{")).status, 409);
	assert.equal(
		(await post(headers, JSON.stringify({ url }).padEnd(131072))).status,
		409,
	);
	let revoked = false;
	const stream = new ReadableStream(
		{
			async pull(controller) {
				await sql(e, "UPDATE sessions SET bearer=NULL").run();
				revoked = true;
				controller.enqueue(new TextEncoder().encode(JSON.stringify({ url })));
				controller.close();
			},
		},
		{ highWaterMark: 0 },
	);
	const req = new Request(origin + "/api/bookmarks", {
		method: "POST",
		headers,
		body: stream,
		duplex: "half",
	} as RequestInit);
	assert.equal((await app.request(req, {}, e)).status, 401);
	assert.ok(revoked);
	assert.equal(await sql(e, "SELECT count(*) n FROM folders").first("n"), 0);
	assert.equal(await sql(e, "SELECT count(*) n FROM bookmarks").first("n"), 0);
});

test("capture saves URLs excluded by the fetch policy without queuing metadata", async () => {
	const { e, request } = await library();
	e.FETCH_ALLOWLIST = "example.org";
	for (const link of [
		"https://example.net/read",
		"http://example.org/post",
		url + "?token=fixture",
		url + "#section",
	]) {
		assert.equal((await request("bookmarks", { url: link })).status, 201);
	}
	assert.equal(await sql(e, "SELECT count(*) n FROM bookmarks").first("n"), 4);
	assert.equal(await sql(e, "SELECT count(*) n FROM jobs").first("n"), 0);
});

test("capture finds the root Inbox without scanning the owner's folders", async () => {
	const { e, request } = await library();
	await sql(
		e,
		`WITH RECURSIVE f(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM f WHERE n<1000)
		INSERT INTO folders(owner_id,name) SELECT ?, 'A'||n FROM f`,
		e.OWNER_TELEGRAM_ID,
	).run();
	const inbox = await ensureFolder(e, ["Inbox"]);
	let reads = 0;
	e.DB = new Proxy(e.DB, {
		get(target, key) {
			if (key !== "batch") return Reflect.get(target, key);
			return async (statements: D1PreparedStatement[]) => {
				const results = await target.batch(statements);
				for (const result of results) reads += result.meta.rows_read;
				return results;
			};
		},
	});
	assert.equal((await request("bookmarks", { url })).status, 201);
	assert.equal((await get(e, 1)).folder_id, inbox);
	assert.ok(reads > 0 && reads < 100, `capture read ${reads} rows`);
});

test("capture locks an explicit nested folder, queues metadata once only when enabled", async () => {
	const { e, request } = await library();
	e.FETCH_ALLOWLIST = "example.org";
	const folder_id = await ensureFolder(e, ["อ่าน", "คืนนี้"]);
	const input = { url, folder_id, note: "เก็บไว้" };
	assert.equal((await request("bookmarks", input)).status, 201);
	assert.equal((await request("bookmarks", { url })).status, 200);
	assert.equal(await sql(e, "SELECT count(*) n FROM folders").first("n"), 2);
	assert.deepEqual(
		(await sql(e, "SELECT kind,payload FROM jobs").all()).results,
		[{ kind: "metadata", payload: '{"id":1}' }],
	);
	await enrich(e, 1, async () => ({ text: "<title>Programming</title>" }));
	const saved = await get(e, 1);
	assert.equal(saved.title, "Programming");
	assert.equal(saved.folder_id, folder_id);
	assert.equal(saved.note, input.note);
	assert.equal(await sql(e, "SELECT count(*) n FROM folders").first("n"), 2);
	e.LOCAL_ONLY = "true";
	assert.equal(
		(await request("bookmarks", { url: url + "/local" })).status,
		201,
	);
	assert.equal(await sql(e, "SELECT count(*) n FROM jobs").first("n"), 1);
});

test("a failed capture rolls back its folder, tags, bookmark and metadata", async () => {
	const { e, request } = await library();
	e.FETCH_ALLOWLIST = "example.org";
	await e.DB.prepare(
		"CREATE TRIGGER stop_job BEFORE INSERT ON jobs BEGIN SELECT RAISE(ABORT,'fixture'); END",
	).run();
	const result = await request("bookmarks", { url, tags: ["อ่าน"] });
	assert.equal(result.status, 500);
	assert.deepEqual(await result.json(), { error: "ทำรายการไม่สำเร็จ" });
	assert.deepEqual(
		await sql(
			e,
			`SELECT (SELECT count(*) FROM bookmarks) b,
			(SELECT count(*) FROM tags) t, (SELECT count(*) FROM folders) f,
			(SELECT count(*) FROM bookmark_tags) bt, (SELECT count(*) FROM jobs) j`,
		).first(),
		{ b: 0, t: 0, f: 0, bt: 0, j: 0 },
	);
});

test("generated domain titles survive JSON v1 restore without shortening URL identity", async () => {
	const { e, request } = await library();
	for (const length of [250, 251, 252, 253]) {
		const host = [
			"a".repeat(63),
			"b".repeat(63),
			"c".repeat(63),
			"d".repeat(length - 196),
			"org",
		].join(".");
		assert.equal(host.length, length);
		const url = "https://" + host + "/read";
		const response = await request("bookmarks", { url });
		assert.equal(response.status, 201);
		const { id } = (await response.json()) as { id: number };
		assert.deepEqual(await (await request("bookmarks", { url })).json(), {
			id,
			version: 1,
			status: "duplicate",
		});
	}
	const data = await backup(e);
	const parsed = readImport(JSON.stringify(data));
	assert.equal(parsed.invalid, 0);
	assert.equal(parsed.items.length, 4);
	const restored = await fixture();
	// Backup lists newest IDs first. Restore oldest first to compare the full envelope.
	assert.equal(await merge(restored, parsed.items.reverse(), true), 4);
	assert.deepEqual(await backup(restored), data);
	for (const item of data.items) {
		assert.equal(item.title.length, 250);
		assert.equal(item.title, new URL(item.original_url).hostname.slice(0, 250));
	}
});

test("capture rejects malformed UTF-8 but decodes a Thai character across chunks", async () => {
	const e = await fixture();
	const origin = e.PUBLIC_BASE_URL;
	const { token } = await login(e, signed());
	const post = (note: Uint8Array) => {
		const stream = new ReadableStream({
			start(controller) {
				const encoder = new TextEncoder();
				controller.enqueue(
					encoder.encode(JSON.stringify({ url }).slice(0, -1) + ',"note":"'),
				);
				controller.enqueue(note.slice(0, 1));
				controller.enqueue(note.slice(1));
				controller.enqueue(encoder.encode('"}'));
				controller.close();
			},
		});
		return app.request(
			new Request(origin + "/api/bookmarks", {
				method: "POST",
				headers: { origin, authorization: "Bearer " + token },
				body: stream,
				duplex: "half",
			} as RequestInit),
			{},
			e,
		);
	};
	assert.equal((await post(Uint8Array.of(255, 65))).status, 409);
	assert.equal(await sql(e, "SELECT count(*) n FROM bookmarks").first("n"), 0);
	assert.equal((await post(new TextEncoder().encode("อ่าน"))).status, 201);
	assert.equal((await get(e, 1)).note, "อ่าน");
});

test("metadata creates a rule folder only for an active, unlocked capture at write time", async () => {
	const { e, request } = await library();
	e.FETCH_ALLOWLIST = "example.org";
	const chosen = await ensureFolder(e, ["เลือกเอง"]);
	for (const id of [1, 2, 3]) {
		assert.equal((await request("bookmarks", { url: url + id })).status, 201);
		const row = await get(e, id);
		await enrich(e, id, async () => {
			if (id === 1) await edit(e, row, { folder_id: chosen });
			if (id === 2) await edit(e, row, { deleted_at: Date.now() });
			return { text: "<title>Programming</title>" };
		});
		assert.equal(
			await sql(
				e,
				"SELECT count(*) n FROM folders WHERE name='Development'",
			).first("n"),
			id === 3 ? 1 : 0,
		);
	}
	assert.equal((await get(e, 1)).folder_id, chosen);
	assert.ok((await get(e, 2)).deleted_at);
	assert.equal((await get(e, 3)).folder, "Development");
});

test("capture saves and deduplicates a URL whose percent encoding is not UTF-8", async () => {
	const { request } = await library();
	const input = { url: "https://example.org/%A1%D2%C3" };
	const saved = await request("bookmarks", input);
	assert.equal(saved.status, 201);
	assert.equal(((await saved.json()) as { status: string }).status, "added");
	assert.equal(
		((await (await request("bookmarks", input)).json()) as { status: string })
			.status,
		"duplicate",
	);
});
