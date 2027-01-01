import { related } from "../api/modules/bookmarks/related";
import { mkdtempSync, cpSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Miniflare } from "miniflare";
import assert from "node:assert/strict";
import { test } from "node:test";
import { migrate, migrations } from "./db";
import { all, sql, type Env } from "../api/database/db";
import { library } from "./library-api";
import { bulk } from "../api/modules/bookmarks/bulk";
import { listPage, rediscover } from "../api/modules/bookmarks/queries";

// Capture the real bound query for replay with D1 metadata and EXPLAIN.
function captureQuery(e: Env) {
	const captured = { statement: "", args: [] as unknown[] };
	const DB = new Proxy(e.DB, {
		get(target, key) {
			if (key !== "prepare") return Reflect.get(target, key);
			return (statement: string) => ({
				bind(...args: unknown[]) {
					Object.assign(captured, { statement, args });
					return target.prepare(statement).bind(...args);
				},
			});
		},
	});
	return { measured: { ...e, DB }, captured };
}

test("V2 upgrade preserves every legacy field through interrupted migration and batch failure", async (t) => {
	const root = mkdtempSync(join(tmpdir(), "mindcache-rehearsal-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const current = join(root, "current"),
		backup = join(root, "backup"),
		restored = join(root, "restored");
	async function open(path: string) {
		const mf = new Miniflare({
			modules: true,
			script: "export default {fetch(){return new Response()}}",
			d1Persist: path,
			d1Databases: ["DB"],
		});
		const DB = (await mf.getD1Database("DB")) as unknown as D1Database;
		return { mf, e: { DB, OWNER_TELEGRAM_ID: "123" } as Env };
	}
	let { mf, e } = await open(current);
	try {
		await migrate(e.DB, migrations.slice(0, 3));
		const seed = [
			"INSERT INTO folders VALUES(1,'123','หลัก',NULL,4),(2,'123','รอง',1,2),(3,'123','ลึก',2,7)",
			...["manual", "ai", "rule"].map(
				(source, i) =>
					`INSERT INTO bookmarks(owner_id,original_url,canonical_url,title,note,folder_id,created_at,deleted_at,version,source,stamp,summary) VALUES('123','https://example.org/${i}','legacy-${i}','ไทย 📝','โน้ต',3,10,${i === 2 ? 20 : "NULL"},8,'${source}','s${i}','สรุป')`,
			),
			"INSERT INTO tags VALUES(1,'123','ไทย')",
			"INSERT INTO bookmark_tags VALUES(1,1),(2,1)",
			"INSERT INTO processed_updates VALUES(4,'done',5)",
			"INSERT INTO settings(owner_id,ttl,conversation,epoch) VALUES('123',3,'{}',1)",
			"INSERT INTO reminders(owner_id,bookmark_id,due) VALUES('123',1,999)",
			"INSERT INTO feeds(owner_id,url,folder_id,due) VALUES('123','https://feed.invalid',1,90)",
			"INSERT INTO feed_items VALUES(1,'id','https://item.invalid')",
			"INSERT INTO jobs(job_key,owner_id,kind,payload,due) VALUES('j','123','export','{}',99)",
			"INSERT INTO delivery_log(occurrence,owner_id,status) VALUES('d','123','unknown')",
			"INSERT INTO ai_usage VALUES('req','123','20261230','202612',555,'unknown')",
			"INSERT INTO ai_cache VALUES('123','hash','{}')",
			"INSERT INTO suggestions VALUES(1,8,'{}')",
			"INSERT INTO sessions VALUES('init','123','test','proof',100)",
			"INSERT INTO opens VALUES(1,'123',1,90)",
			"INSERT INTO previews VALUES('123','d',23)",
		];
		await e.DB.batch(seed.map((s) => sql(e, s)));
		await assert.rejects(
			sql(e, "UPDATE bookmarks SET canonical_url='legacy-0' WHERE id=2").run(),
		);
		const tables = await all<{ name: string }>(
			e,
			"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
		);
		const snapshots = await Promise.all(
			tables.map(async ({ name }) => {
				assert.match(name, /^[a-z_]+$/);
				const rows = await all<Record<string, unknown>>(
					e,
					"SELECT * FROM " + name + " ORDER BY rowid",
				);
				assert.ok(rows.length);
				return { rows, name, columns: Object.keys(rows[0]).join(",") };
			}),
		);
		await mf.dispose();
		cpSync(current, backup, { recursive: true });
		cpSync(backup, restored, { recursive: true });
		({ mf, e } = await open(restored));
		for (const { rows, name } of snapshots)
			assert.deepEqual(
				await all(e, "SELECT * FROM " + name + " ORDER BY rowid"),
				rows,
				name,
			);
		await mf.dispose();
		({ mf, e } = await open(current));
		await migrate(e.DB, migrations.slice(3, 4));
		await sql(
			e,
			"INSERT INTO shortcut_tokens(user_id,token_hash,scope,created_at,expires_at) VALUES('123','fake','shortcut:save',1,100)",
		).run();
		await assert.rejects(
			e.DB.batch([
				sql(e, "CREATE TABLE interrupted(id INTEGER)"),
				sql(e, "INSERT INTO tags VALUES(1,'123','ซ้ำ')"),
			]),
		);
		assert.equal(
			await sql(
				e,
				"SELECT name FROM sqlite_master WHERE name='interrupted'",
			).first(),
			null,
		);
		await migrate(e.DB, migrations.slice(4));
		for (const { rows, name, columns } of snapshots)
			assert.deepEqual(
				await all(e, "SELECT " + columns + " FROM " + name + " ORDER BY rowid"),
				rows,
				name,
			);
		assert.deepEqual(
			await all(
				e,
				"SELECT title_locked,folder_locked FROM bookmarks ORDER BY id",
			),
			[1, 1, 0].map((n) => ({ title_locked: n, folder_locked: n })),
		);
		assert.equal(
			await sql(e, "SELECT token_hash FROM shortcut_tokens").first(
				"token_hash",
			),
			"fake",
		);
		assert.deepEqual(await all(e, "PRAGMA foreign_key_check"), []);
		await assert.rejects(
			e.DB.batch([
				sql(e, "UPDATE bookmarks SET version=9 WHERE id=1"),
				sql(e, "INSERT INTO tags VALUES(1,'123','ซ้ำ')"),
			]),
		);
		assert.equal(
			await sql(e, "SELECT version FROM bookmarks WHERE id=1").first("version"),
			8,
		);
	} finally {
		await mf.dispose();
	}
	// Miniflare rejects PRAGMA integrity_check with SQLITE_AUTH. Inspect the closed local DB read-only.
	const sqliteFile = readdirSync(current, {
		recursive: true,
		encoding: "utf8",
	}).find((p) => /[a-f0-9]{64}\.sqlite$/.test(p));
	assert.ok(sqliteFile);
	const copy = new DatabaseSync(join(current, sqliteFile), { readOnly: true });
	try {
		assert.equal(
			copy.prepare("PRAGMA integrity_check").get()?.integrity_check,
			"ok",
		);
		assert.deepEqual(copy.prepare("PRAGMA foreign_key_check").all(), []);
	} finally {
		copy.close();
	}
});

test("A1 export keyset reads a bounded window including trash without sorting the owner's entire library", async () => {
	const { e } = await library(1);
	await sql(
		e,
		`WITH RECURSIVE seq(n) AS (SELECT 2 UNION ALL SELECT n+1 FROM seq WHERE n<1000)
		INSERT INTO bookmarks(owner_id,original_url,canonical_url,title,folder_id,created_at,deleted_at,stamp)
		SELECT '123','https://example.org/'||n,'seed-'||n,'ไทย',1,n,iif(n%2=1,n,NULL),'fixture' FROM seq`,
	).run();
	const { measured, captured } = captureQuery(e);
	const page = await listPage(measured, {
		view: "all",
		upper: 1000,
		after: 900,
	});
	assert.equal(page.nextCursor, "890");
	const result = await sql(e, captured.statement, ...captured.args).all<{
		id: number;
	}>();
	assert.deepEqual(
		result.results.map((row) => row.id),
		Array.from({ length: 11 }, (_, i) => 899 - i),
	);
	assert.ok(
		result.meta.rows_read < 100,
		"read " + result.meta.rows_read + " rows",
	);
	const plan = await all<{ detail: string }>(
		e,
		"EXPLAIN QUERY PLAN " + captured.statement,
		...captured.args,
	);
	assert.ok(
		!plan.some((row) => row.detail.includes("TEMP B-TREE FOR ORDER BY")),
	);
	assert.equal(
		(await listPage(e, { view: "all", upper: 50, after: 900 })).items[0].id,
		50,
	);
	assert.deepEqual(
		(await listPage(e, { view: "all", upper: 0, after: 900 })).items,
		[],
	);
});

test("bulk guard materializes once and reads eligible primary keys", async () => {
	const { e } = await library(2);
	const { measured, captured } = captureQuery(e);
	const items = [
		{ id: 1, version: 1 },
		{ id: 2, version: 1 },
	];
	await bulk(measured, items, { is_read: 1 });
	const plan = await all<{ detail: string }>(
		e,
		"EXPLAIN QUERY PLAN " + captured.statement,
		...captured.args,
	);
	assert.equal(
		plan.filter((x) => x.detail.includes("MATERIALIZE eligible")).length,
		1,
	);
	assert.ok(plan.some((x) => x.detail.includes("INTEGER PRIMARY KEY")));
});

test("D2 popular tag and folder walk bounded windows before scoring", async () => {
	const { e } = await library(1);
	await e.DB.batch([
		sql(
			e,
			`WITH RECURSIVE seq(n) AS (SELECT 2 UNION ALL SELECT n+1 FROM seq WHERE n<10000)
			INSERT INTO bookmarks(owner_id,original_url,canonical_url,title,folder_id,created_at,stamp)
			SELECT '123','https://example.org/'||n,'seed-'||n,'ไทย',1,n,'fixture' FROM seq`,
		),
		sql(e, "INSERT INTO bookmark_tags SELECT id,1 FROM bookmarks WHERE id>1"),
	]);
	const { measured, captured } = captureQuery(e);
	const rows = await related(measured, 1);
	assert.deepEqual(
		rows.map((row) => row.id),
		[10000, 9999, 9998],
	);
	const result = await sql(e, captured.statement, ...captured.args).all();
	assert.equal(result.meta.rows_written, 0);
	assert.ok(
		result.meta.rows_read < 500,
		"read " + result.meta.rows_read + " rows",
	);
	const plan = await all<{ detail: string }>(
		e,
		"EXPLAIN QUERY PLAN " + captured.statement,
		...captured.args,
	);
	for (const index of ["by_tag", "folder_items"])
		assert.ok(plan.some((row) => row.detail.includes(index)));
});

test("D3 uses unread to seek directly past trash and read items without sorting", async () => {
	const { e } = await library(1);
	await sql(
		e,
		`WITH RECURSIVE seq(n) AS (SELECT 2 UNION ALL SELECT n+1 FROM seq WHERE n<10000)
		INSERT INTO bookmarks(owner_id,original_url,canonical_url,title,folder_id,created_at,stamp,is_read,deleted_at)
		SELECT '123','https://example.org/'||n,'seed-'||n,'ไทย',1,n,'fixture',
			n<5000,CASE WHEN n>=5000 AND n<9998 THEN 1 END FROM seq`,
	).run();
	const { measured, captured } = captureQuery(e);
	const rows = await rediscover(measured, 1_000_000_000);
	assert.deepEqual(
		rows.map((row) => row.id),
		[9998, 9999, 10000],
	);
	const result = await sql(e, captured.statement, ...captured.args).all();
	assert.equal(result.meta.rows_written, 0);
	assert.ok(
		result.meta.rows_read < 20,
		"read " + result.meta.rows_read + " rows",
	);
	const plan = await all<{ detail: string }>(
		e,
		"EXPLAIN QUERY PLAN " + captured.statement,
		...captured.args,
	);
	assert.ok(plan.some((row) => row.detail.includes("USING INDEX unread")));
	assert.ok(!plan.some((row) => row.detail.includes("TEMP B-TREE")));
});
