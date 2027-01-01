import assert from "node:assert/strict";
import test from "node:test";
import { sql } from "../api/database/db";
import type { Item } from "../shared/bookmarks";
import { readImport } from "../web/features/settings/import";
import {
	backupFiles,
	envelope,
	importGroups,
	maxBackupBytes,
} from "../web/features/settings/transfer";
import { library } from "./library-api";

function text(id: number): Item {
	return {
		title: "ไทย",
		original_url: "",
		capture_source: "ios_shortcut",
		original_content: id + "ก".repeat(4095),
		note: "",
		tags: [],
		path: ["แม่", "ลูก"],
		created_at: 1,
		deleted_at: null,
		favorite: 0,
		is_read: 0,
		summary: null,
	};
}
test("exact UTF-8 envelope, Thai, identical groups, expiration and safe re-preview", async () => {
	const { e, request } = await library();
	const items = Array.from({ length: 10 }, (_, id) => text(id));
	const bytes = () => Buffer.byteLength(JSON.stringify(envelope(items, false)));
	for (const item of items) {
		const left = 131072 - bytes();
		if (!left) break;
		item.note =
			left >= 4500
				? "ท".repeat(1500)
				: "ท".repeat(Math.floor(left / 3)) + "x".repeat(left % 3);
	}
	assert.equal(bytes(), 131072);
	const groups = importGroups(items);
	assert.equal(groups.length, 1);
	const preview = envelope(groups[0], false);
	const commit = envelope(groups[0], true);
	assert.equal((await request("import", preview)).status, 200);
	await sql(e, "UPDATE previews SET expires=0").run();
	assert.equal((await request("import", commit)).status, 409);
	assert.equal(await sql(e, "SELECT count(*) n FROM bookmarks").first("n"), 0);
	assert.equal((await request("import", preview)).status, 200);
	assert.deepEqual(await (await request("import", commit)).json(), {
		added: 10,
	});
	assert.deepEqual(await (await request("import", preview)).json(), {
		added: 0,
	});
	items[9].note += "x";
	assert.equal(bytes(), 131073);
	assert.equal((await request("import", envelope(items, false))).status, 409);
	assert.deepEqual(
		importGroups(items).map((g) => g.length),
		[9, 1],
	);
	assert.deepEqual(
		importGroups(items.map((i) => ({ ...i, path: Array(12).fill("ก") }))).map(
			(g) => g.length,
		),
		[2, 2, 2, 2, 2],
	);
});

test("late import preview expires before its session and requires a new confirmation", async (t) => {
	const { e, request } = await library();
	const end = await sql(e, "SELECT expires FROM sessions").first<number>(
		"expires",
	);
	assert.ok(end);
	let now = end - 120_000;
	t.mock.method(Date, "now", () => now);
	const check = (id: number) => request("import", envelope([text(id)], false));
	const write = (id: number) => request("import", envelope([text(id)], true));
	const count = () => sql(e, "SELECT count(*) n FROM bookmarks").first("n");
	assert.equal((await check(1)).status, 200);
	assert.equal((await check(2)).status, 200);
	now = end - 60_001;
	assert.equal((await write(1)).status, 200);
	now++;
	assert.equal((await write(2)).status, 409);
	assert.equal(await count(), 1);
	assert.deepEqual(await (await check(2)).json(), { added: 1 });
	assert.equal(await count(), 1);
	assert.equal((await write(2)).status, 200);
	assert.equal(await count(), 2);
	assert.equal((await check(3)).status, 200);
	now = end;
	assert.equal((await write(3)).status, 401);
	assert.equal((await check(3)).status, 401);
	assert.equal(await count(), 2);
});

test("multiple web backup files round trip through the JSON v1 importer within the UTF-8 ceiling", async () => {
	const parts: Blob[] = [];
	const total = 1400;
	for (let i = 0; i < total; i += 10)
		parts.push(
			new Blob([
				Array.from({ length: 10 }, (_, n) =>
					JSON.stringify({
						...text(n),
						original_content: "ก".repeat(4090) + (i + n),
					}),
				).join(","),
			]),
		);
	const manifest = {
		run: "test",
		parts: parts.length,
		items: total,
		checksums: parts.map(() => "x".repeat(64)),
	};
	const files = backupFiles(parts, manifest);
	assert.equal(files.length, 2);
	const restored: string[] = [];
	for (const file of files) {
		assert.ok(file.size <= maxBackupBytes);
		const data = await file.text();
		assert.deepEqual(JSON.parse(data).manifest, manifest);
		const parsed = readImport(data);
		assert.equal(parsed.invalid + parsed.duplicates, 0);
		restored.push(
			...parsed.items.map((item) => item.original_content?.slice(4090) ?? ""),
		);
	}
	assert.deepEqual(
		restored,
		Array.from({ length: total }, (_, i) => String(i)),
	);
});
