import assert from "node:assert/strict";
import { test } from "node:test";
import { all, sql } from "../api/database/db";
import { app } from "../api/index";
import { rediscover } from "../api/modules/bookmarks/queries";
import { library } from "./library-api";

const path = "bookmarks?paged=1&view=library&rediscovery=1";

test("D3 requires more than seven full days across Bangkok month boundaries", async () => {
	const { e } = await library(3);
	const now = Date.parse("2028-03-07T00:05:00+07:00");
	const cutoff = Date.parse("2028-02-29T00:05:00+07:00");
	await e.DB.batch([
		sql(e, "DELETE FROM bookmark_tags"),
		sql(e, "UPDATE bookmarks SET created_at=?+id-2", cutoff),
	]);
	assert.deepEqual(await rediscover(e, now - 1), []);
	assert.deepEqual(
		(await rediscover(e, now)).map((row) => row.id),
		[1],
	);
	assert.deepEqual(
		(await rediscover(e, now + 1)).map((row) => row.id),
		[1, 2],
	);
});

test("D3 is opt-in, session protected and returns only the oldest three active unread items", async () => {
	const { e, request } = await library(8);
	await e.DB.batch([
		sql(
			e,
			"INSERT OR REPLACE INTO settings(owner_id,automation,digest_due) VALUES('123',1,100)",
		),
		sql(e, "UPDATE bookmarks SET created_at=10"),
		sql(e, "UPDATE bookmarks SET deleted_at=1 WHERE id=1"),
		sql(e, "UPDATE bookmarks SET is_read=1 WHERE id=2"),
		sql(e, "UPDATE bookmarks SET owner_id='999' WHERE id=3"),
		sql(
			e,
			"UPDATE bookmarks SET created_at=5, original_url='', original_content='ข้อความ', capture_source='ios_shortcut' WHERE id=8",
		),
		sql(e, "DELETE FROM bookmark_tags WHERE bookmark_id=8"),
	]);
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
	assert.equal(
		(await request("bookmarks?paged=1&rediscovery=yes")).status,
		409,
	);
	const regular = await (
		await request("bookmarks?paged=1&view=library")
	).json();
	assert.ok(regular && typeof regular === "object");
	assert.ok(!Object.hasOwn(regular, "rediscovery"));
	assert.deepEqual(
		await (
			await request("bookmarks?paged=1&view=library&rediscovery=0")
		).json(),
		regular,
	);
	const result = await request(path);
	assert.equal(result.status, 200);
	assert.equal(result.headers.get("cache-control"), "no-store");
	const { rediscovery, ...page } = (await result.json()) as {
		rediscovery: { id: number; original_content: string | null }[];
	};
	assert.deepEqual(page, regular);
	assert.deepEqual(
		rediscovery.map((row) => row.id),
		[8, 4, 5],
	);
	assert.deepEqual(
		rediscovery.map((row) => row.original_content),
		["ข้อความ", null, null],
	);
	assert.deepEqual(Object.keys(rediscovery[0]).sort(), [
		"created_at",
		"id",
		"original_content",
		"original_url",
		"title",
	]);
	for (const suffix of ["&cursor=5", "&q=ไทย", "&folder=1", "&tag=ไทย"]) {
		assert.ok(
			!Object.hasOwn(
				await (await request(path + suffix)).json(),
				"rediscovery",
			),
		);
	}
	assert.ok(
		!Object.hasOwn(
			await (
				await request("bookmarks?paged=1&view=trash&rediscovery=1")
			).json(),
			"rediscovery",
		),
	);
	const state = () =>
		all(e, "SELECT id,is_read,version FROM bookmarks ORDER BY id");
	const before = await state();
	assert.equal(await sql(e, "SELECT count(*) FROM opens").first("count(*)"), 0);
	assert.equal((await request("bookmarks/4/open", {})).status, 200);
	await request(path);
	assert.deepEqual(await state(), before);
	assert.equal(await sql(e, "SELECT count(*) FROM opens").first("count(*)"), 1);
	assert.equal(
		await sql(e, "SELECT count(*) FROM delivery_log").first("count(*)"),
		0,
	);
	assert.equal(
		await sql(e, "SELECT digest_due FROM settings WHERE owner_id='123'").first(
			"digest_due",
		),
		100,
	);
	await sql(e, "UPDATE bookmarks SET is_read=1").run();
	assert.deepEqual(
		((await (await request(path)).json()) as { rediscovery: unknown[] })
			.rediscovery,
		[],
	);
});

test("D3 optional query failure leaves the first page usable", async () => {
	const { e, request } = await library(1);
	const normal = await (await request("bookmarks?paged=1")).json();
	let failures = 0;
	e.DB = new Proxy(e.DB, {
		get(target, key) {
			if (key !== "prepare") return Reflect.get(target, key);
			return (statement: string) => {
				if (statement.includes("INDEXED BY unread")) {
					failures++;
					throw Error("fixture failure");
				}
				return target.prepare(statement);
			};
		},
	});
	const result = await request(path);
	assert.equal(result.status, 200);
	const { rediscovery, ...page } = (await result.json()) as {
		rediscovery: unknown[];
	};
	assert.deepEqual(page, normal);
	assert.deepEqual(rediscovery, []);
	assert.equal(failures, 1);
});
