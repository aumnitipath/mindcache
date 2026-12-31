import assert from "node:assert/strict";
import { test } from "node:test";
import { sql } from "../api/database/db";
import { app } from "../api/index";
import type { listPage } from "../api/modules/bookmarks/queries";
import type { Row } from "../shared/bookmarks";
import { library } from "./library-api";

const ids = (items: { id: number }[]) => items.map((item) => item.id);

test("D2 exact title or tag beats prefixes and substrings across ranked pages", async () => {
	const { e, request, add } = await library(22);
	await e.DB.batch([
		sql(
			e,
			"UPDATE bookmarks SET title=CASE WHEN id<=10 THEN 'SQL' WHEN id<=20 THEN 'Sql เบื้องต้น' ELSE 'เรียน SQL' END",
		),
		sql(e, "INSERT INTO tags VALUES(2,'123','sQL'),(3,'123','SQLite')"),
		sql(e, "INSERT INTO bookmark_tags VALUES(21,2),(22,3)"),
	]);
	const page = async (cursor = "") => {
		const res = await request(
			"bookmarks?paged=1&q=sql&cursor=" + encodeURIComponent(cursor),
		);
		assert.equal(res.status, 200);
		return (await res.json()) as Awaited<ReturnType<typeof listPage>>;
	};
	const first = await page();
	assert.deepEqual(ids(first.items), [21, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
	assert.equal("rank" in first.items[0], false);
	assert.equal(first.nextCursor, "0:2");
	await add(23);
	await sql(e, "UPDATE bookmarks SET title='SQL' WHERE id=23").run();
	const second = await page(first.nextCursor);
	assert.deepEqual(ids(second.items), [1, 22, 20, 19, 18, 17, 16, 15, 14, 13]);
	assert.equal(second.nextCursor, "1:13");
	const third = await page(second.nextCursor);
	assert.deepEqual(ids(third.items), [12, 11]);
	assert.equal(third.hasMore, false);
	assert.equal(third.nextCursor, null);
	assert.deepEqual(
		ids((await (await request("bookmarks?q=SQL&page=3")).json()) as Row[]),
		[13, 12, 11],
	);
	for (const cursor of ["3:1", "1:0", "0:-2", "2:1:1", "1:9007199254740992"]) {
		assert.equal(
			(await request("bookmarks?paged=1&q=sql&cursor=" + cursor)).status,
			409,
		);
	}
	assert.equal((await request("bookmarks?paged=1&cursor=0:1")).status, 409);
	assert.deepEqual(ids((await page("3")).items), [2, 1]);
});

test("D2 literal Thai and wildcard search includes summaries only by request", async () => {
	const { e, request } = await library(8);
	const q = "ทด%_สอบ";
	for (const [i, field] of [
		"summary",
		"note",
		"original_content",
		"original_url",
		"title",
		"summary",
	].entries()) {
		await sql(
			e,
			`UPDATE bookmarks SET ${field}=? WHERE id=?`,
			(i === 1 ? "" : "ก่อน") + q + "หลัง",
			i + 1,
		).run();
	}
	await sql(e, "UPDATE bookmarks SET title='ทดXสอบ' WHERE id=7").run();
	await sql(e, "UPDATE bookmarks SET deleted_at=1 WHERE id=6").run();
	await sql(
		e,
		"UPDATE bookmarks SET owner_id='999', title=? WHERE id=8",
		q,
	).run();
	const search = async (options = "") =>
		ids(
			(await (
				await request("bookmarks?q=" + encodeURIComponent(q) + options)
			).json()) as Row[],
		);
	assert.deepEqual(await search(), [2, 5, 4, 3]);
	assert.deepEqual(await search("&summary=0"), [2, 5, 4, 3]);
	assert.deepEqual(
		await search("&summary=1&tag=ไทย&folder=1"),
		[2, 5, 4, 3, 1],
	);
	assert.deepEqual(await search("&summary=1&view=trash"), [6]);
	assert.deepEqual(await search("&summary=1&view=fav"), []);
	assert.equal((await request("bookmarks?q=" + "ก".repeat(200))).status, 200);
	assert.equal((await request("bookmarks?q=" + "ก".repeat(201))).status, 409);
	assert.equal((await request("bookmarks?q=x&summary=yes")).status, 409);
});

test("D2 related uses owner session, distinct evidence, and active targets only", async () => {
	const { e, request } = await library(8);
	await e.DB.batch([
		sql(
			e,
			"INSERT INTO folders(id,owner_id,name) VALUES(102,'123','งาน'),(103,'123','อื่น')",
		),
		sql(e, "DELETE FROM bookmark_tags WHERE bookmark_id IN (4,5,8)"),
		sql(e, "UPDATE tags SET name='MSSQL'"),
		sql(e, "UPDATE bookmarks SET folder_id=102 WHERE id IN (3,5)"),
		sql(e, "UPDATE bookmarks SET folder_id=103 WHERE id=8"),
		sql(e, "UPDATE bookmarks SET deleted_at=1 WHERE id=6"),
		sql(e, "UPDATE bookmarks SET owner_id='999' WHERE id=7"),
	]);
	const path = "bookmarks/1/related";
	const res = await request(path);
	assert.equal(res.status, 200);
	assert.equal(res.headers.get("cache-control"), "no-store");
	const rows = (await res.json()) as { id: number; reason: string }[];
	assert.deepEqual(ids(rows), [2, 3, 4]);
	assert.deepEqual(
		rows.map((r) => r.reason),
		["แท็กเดียวกัน #MSSQL", "แท็กเดียวกัน #MSSQL", "หมวดเดียวกัน Inbox"],
	);
	for (const id of [6, 7, 8, 999])
		assert.deepEqual(
			await (await request("bookmarks/" + id + "/related")).json(),
			[],
		);
	assert.equal((await request("bookmarks/0/related")).status, 409);
	const target = e.PUBLIC_BASE_URL + "/api/" + path;
	assert.equal((await app.request(target, {}, e)).status, 401);
	assert.equal(
		(
			await app.request(
				target,
				{ headers: { origin: "https://other.example" } },
				e,
			)
		).status,
		403,
	);
	assert.equal(await sql(e, "SELECT count(*) FROM opens").first("count(*)"), 0);
});

test("D2 recent trash cannot crowd active tag and folder matches out of the candidate windows", async () => {
	const { e, request } = await library(16);
	await e.DB.batch([
		sql(e, "INSERT INTO folders(id,owner_id,name) VALUES(102,'123','งาน')"),
		sql(e, "UPDATE bookmarks SET folder_id=102 WHERE id=2"),
		sql(e, "DELETE FROM bookmark_tags WHERE bookmark_id=3"),
		sql(e, "UPDATE bookmarks SET deleted_at=1 WHERE id>3"),
	]);
	assert.deepEqual(
		ids((await (await request("bookmarks/1/related")).json()) as Row[]),
		[2, 3],
	);
});
