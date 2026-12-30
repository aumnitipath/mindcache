import assert from "node:assert/strict";
import { test } from "node:test";
import { library } from "./library-api";
import { get, list, listPage } from "../api/modules/bookmarks/queries";
import { edit } from "../api/modules/bookmarks/writes";
import { ensureFolder } from "../api/modules/folders/tree";
import { sql } from "../api/database/db";
import { enrich } from "../api/jobs/metadata";
import type { Row } from "../shared/bookmarks";

test("A2 stale first/middle/last, ownership and malformed bulk never write a subset", async () => {
	const { e, request } = await library(10);
	const rows = await list(e, {}),
		items = rows.map(({ id, version }) => ({ id, version }));
	const send = (input: unknown, patch: unknown = { is_read: 1 }) =>
		request("bookmarks/bulk", { items: input, patch });
	const other = await ensureFolder({ ...e, OWNER_TELEGRAM_ID: "456" }, ["บ้าน"]);
	for (const i of [0, 5, 9])
		assert.equal(
			(await send(items.map((r, k) => (i === k ? { ...r, version: 2 } : r))))
				.status,
			409,
		);
	for (const input of [
		[],
		null,
		[items[0], items[0]],
		[...items, { id: 11, version: 1 }],
		[null],
		[...items.slice(1), { id: 999, version: 1 }],
	])
		assert.equal((await send(input)).status, 409);
	for (const patch of [
		{ favorite: 1 },
		{ is_read: 1, folder_id: 1 },
		{ folder_id: other },
		{ deleted_at: null },
		{ is_read: 2 },
		null,
	])
		assert.equal((await send(items, patch)).status, 409);
	await sql(e, "UPDATE bookmarks SET owner_id='456' WHERE id=1").run();
	assert.equal((await send(items)).status, 409);
	await sql(e, "UPDATE bookmarks SET owner_id='123' WHERE id=1").run();
	assert.deepEqual(await list(e, {}), rows);
	assert.deepEqual(await (await send(items)).json(), { updated: 10 });
	const read = await list(e, {});
	assert.deepEqual(
		read,
		rows.map((r) => ({ ...r, is_read: 1, version: 2 })),
	);
	const folder = await ensureFolder(e, ["ย้าย"]);
	let version = 2;
	for (const patch of [
		{ folder_id: folder },
		{ deleted_at: 12345 },
		{ deleted_at: null },
	]) {
		assert.equal(
			(
				await send(
					items.map(({ id }) => ({ id, version })),
					patch,
				)
			).status,
			200,
		);
		version++;
		const actual = await list(e, { view: "all" });
		assert.ok(
			actual.every(
				(r) =>
					r.version === version &&
					r.folder_id === folder &&
					r.deleted_at === (patch.deleted_at ?? null),
			),
		);
	}
});
test("A3 mixed bulk move locks only bookmarks that changed folders", async () => {
	const { e, request } = await library(2);
	const target = (await get(e, 1)).folder_id;
	const other = await ensureFolder(e, ["อีกหมวด"]);
	await sql(e, "UPDATE bookmarks SET folder_id=? WHERE id=2", other).run();
	const response = await request("bookmarks/bulk", {
		items: [
			{ id: 1, version: 1 },
			{ id: 2, version: 1 },
		],
		patch: { folder_id: target },
	});
	assert.equal(response.status, 200);
	const rows = await sql(
		e,
		"SELECT folder_id,source,folder_locked,version FROM bookmarks ORDER BY id",
	).all();
	assert.deepEqual(rows.results, [
		{ folder_id: target, source: "rule", folder_locked: 0, version: 2 },
		{ folder_id: target, source: "manual", folder_locked: 1, version: 2 },
	]);
});
test("A3 note-only form and equal tag sets preserve rule and skip empty changes", async () => {
	const { e } = await library(1);
	const b = await get(e, 1);
	const updated = await edit(e, b, {
		title: " " + b.title + " ",
		folder_id: b.folder_id,
		tags: b.tags,
		note: "  ใหม่  ",
	});
	assert.deepEqual(updated, { ...b, note: "ใหม่", version: 2 });
	assert.deepEqual(
		await edit(e, updated, { note: " ใหม่ ", tags: ["ไทย", "ไทย"] }),
		updated,
	);
	await assert.rejects(edit(e, b, { note: "ใหม่" }));
	await assert.rejects(edit(e, updated, { tags: Array(21).fill("เกิน") }));
	assert.deepEqual(await get(e, 1), updated);
});
test("A3 slow metadata respects independent manual field locks", async () => {
	const { e } = await library(3);
	e.FETCH_ALLOWLIST = "example.org";
	const folder = await ensureFolder(e, ["เลือกเอง"]);
	for (const id of [1, 2, 3]) {
		const row = await get(e, id);
		await enrich(e, id, async () => {
			await edit(
				e,
				row,
				[{ note: "จำไว้" }, { folder_id: folder }, { title: "  ของเรา  " }][
					id - 1
				],
			);
			return { text: "<title>Public</title>" };
		});
		const result = await get(e, id);
		assert.equal(result.title, id === 3 ? "ของเรา" : "Public");
		assert.equal(result.folder_id, id === 2 ? folder : row.folder_id);
		assert.deepEqual(result.tags, ["ไทย"]);
	}
});
test("A4 exact boundary and keyset across incoming writes preserve legacy array", async () => {
	const { e, request, add } = await library(10);
	const page = async (cursor = "") =>
		(await (await request("bookmarks?paged=1&cursor=" + cursor)).json()) as {
			items: Row[];
			hasMore: boolean;
			nextCursor: string | null;
		};
	assert.deepEqual(await page(), {
		items: await list(e, {}),
		hasMore: false,
		nextCursor: null,
	});
	await add(11);
	const one = await page();
	assert.ok(one.hasMore && one.nextCursor);
	await add(12);
	const two = await page(one.nextCursor);
	assert.deepEqual(
		two.items.map((x) => x.id),
		[1],
	);
	assert.equal(two.nextCursor, null);
	assert.deepEqual(
		await (await request("bookmarks?page=2")).json(),
		await list(e, { page: 2 }),
	);
	assert.equal((await request("bookmarks?paged=1&cursor=-1")).status, 409);
});

test("legacy pagination can advance after page two without an empty page", async () => {
	const { e } = await library(21);

	const result = await listPage(e, { page: 2 });
	assert.deepEqual(result.items, await list(e, { page: 2 }));
	assert.equal(result.nextCursor, "2");
	assert.deepEqual(
		(await listPage(e, { cursor: "2" })).items.map((r) => r.id),
		[1],
	);
});

test("A2 simultaneous bulk edits have one winner and preserve every version", async () => {
	const { request, e } = await library(3);
	const items = [1, 2, 3].map((id) => ({ id, version: 1 }));
	const send = () =>
		request("bookmarks/bulk", { items, patch: { is_read: 1 } });
	assert.deepEqual(
		(await Promise.all([send(), send()])).map((r) => r.status).sort(),
		[200, 409],
	);
	assert.deepEqual(
		(await list(e, {})).map((x) => [x.id, x.is_read, x.version]),
		[
			[3, 1, 2],
			[2, 1, 2],
			[1, 1, 2],
		],
	);
});

test("A3 legacy Worker edits between upgrade and rollout survive metadata", async () => {
	const { e } = await library(2);
	e.FETCH_ALLOWLIST = "example.org";
	const other = await ensureFolder(e, ["ผู้ใช้"]);
	await sql(
		e,
		"UPDATE bookmarks SET version=version+1,title='ตั้งเอง',source='manual' WHERE id=1",
	).run();
	await sql(
		e,
		"UPDATE bookmarks SET version=version+1,folder_id=?,source='manual' WHERE id=2",
		other,
	).run();
	for (const id of [1, 2])
		await enrich(e, id, async () => ({ text: "<title>Public</title>" }));
	assert.equal((await get(e, 1)).title, "ตั้งเอง");
	assert.equal((await get(e, 2)).folder_id, other);
});

test("A2 bulk neither moves nor marks deleted or mixed selections as read", async () => {
	const { e, request } = await library(2);
	const target = await ensureFolder(e, ["ปลายทาง"]);
	await sql(e, "UPDATE bookmarks SET deleted_at=12345 WHERE id=1").run();
	const rows = await list(e, { view: "all" });
	assert.equal(rows.length, 2);
	const items = rows.map(({ id, version }) => ({ id, version }));
	for (const selected of [items.filter((item) => item.id === 1), items]) {
		for (const patch of [{ is_read: 1 }, { folder_id: target }]) {
			const response = await request("bookmarks/bulk", {
				items: selected,
				patch,
			});
			assert.equal(response.status, 409);
			assert.deepEqual(await list(e, { view: "all" }), rows);
		}
	}
});
