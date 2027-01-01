import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import { type Env, hash, sql } from "../api/database/db";
import worker, { app } from "../api/index";
import type { Item } from "../shared/bookmarks";
import { migrate, migrations } from "./db";
import { signed } from "./signed";

// Reuse this driver against the D3 checkout with --before-d4.
const beforeD4 = process.argv.includes("--before-d4");
const sizes = [100, 1_000, 10_000];
const warmups = 3;
const rounds = 20;
const day = 86_400_000;
const folderName = "กลุ่ม 1";
const popularTag = "ยอดนิยม";
const base = "https://benchmark.example";
const fixtureOwner = "123";

type Query = { statement: string; parameters: unknown[] };
type Sample = {
	ms: number;
	requests: number;
	telegramCalls: number;
	d1Calls: number;
	queries: Query[];
	rowsRead: number | null;
	rowsWritten: number | null;
};

function instrument(db: D1Database, sample: Sample) {
	const original = new WeakMap<D1PreparedStatement, D1PreparedStatement>();
	const queries = new WeakMap<D1PreparedStatement, Query>();
	function record(statements: D1PreparedStatement[]) {
		sample.d1Calls++;
		for (const statement of statements) {
			const query = queries.get(statement);
			assert.ok(query);
			sample.queries.push(query);
		}
	}

	function count(meta: D1Meta) {
		const { rows_read, rows_written } = meta;
		sample.rowsRead =
			sample.rowsRead !== null && Number.isFinite(rows_read)
				? sample.rowsRead + rows_read
				: null;
		sample.rowsWritten =
			sample.rowsWritten !== null && Number.isFinite(rows_written)
				? sample.rowsWritten + rows_written
				: null;
	}

	function wrap(
		statement: D1PreparedStatement,
		query: Query,
	): D1PreparedStatement {
		const wrapped: D1PreparedStatement = {
			bind(...parameters) {
				return wrap(statement.bind(...parameters), { ...query, parameters });
			},
			async all<T>() {
				record([wrapped]);
				const result = await statement.all<T>();
				count(result.meta);
				return result;
			},
			async run<T>() {
				record([wrapped]);
				const result = await statement.run<T>();
				count(result.meta);
				return result;
			},
			async first<T>(column?: string): Promise<T | null> {
				// D1 first() omits metadata. Use the same query with all() and
				// unwrap the first row so read accounting adds no SQL round trips.
				const { results } = await wrapped.all<Record<string, unknown>>();
				const row = results[0];
				if (!row) return null;
				if (column === undefined) return row as T;
				assert.ok(Object.hasOwn(row, column), "D1 first() column absent");
				return row[column] as T;
			},
			raw(): never {
				throw Error("Extend benchmark accounting before using D1 raw()");
			},
		};
		original.set(wrapped, statement);
		queries.set(wrapped, query);
		return wrapped;
	}
	return {
		prepare(statement) {
			return wrap(db.prepare(statement), { statement, parameters: [] });
		},
		async batch<T>(statements: D1PreparedStatement[]) {
			record(statements);
			const results = await db.batch<T>(
				statements.map((stmt) => {
					const inner = original.get(stmt);
					assert.ok(inner);
					return inner;
				}),
			);
			for (const result of results) count(result.meta);
			return results;
		},
		exec(): never {
			throw Error("Extend benchmark accounting before using D1 exec()");
		},
		withSession(): never {
			throw Error("Extend benchmark accounting before using D1 sessions");
		},
		dump(): never {
			throw Error("D1 dump is outside the benchmark");
		},
	} satisfies D1Database;
}

async function seed(e: Env, size: number) {
	const now = Date.now();
	const folderCount = size / 10;
	const future = now + day;

	await e.DB.batch([
		sql(
			e,
			`WITH RECURSIVE seq(n) AS (
 SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<?
)
INSERT INTO folders(id,owner_id,name,parent_id)
SELECT n,?,'กลุ่ม '||n,CASE WHEN n<4 THEN NULL ELSE n/2 END FROM seq`,
			folderCount,
			fixtureOwner,
		),
		sql(
			e,
			`WITH RECURSIVE seq(n) AS (
 SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<?
)
INSERT INTO bookmarks(
 id,owner_id,original_url,canonical_url,title,note,folder_id,
 favorite,is_read,created_at,deleted_at,stamp
)
SELECT n,?,'https://saved.example/'||n,'https://saved.example/'||n,
 CASE WHEN n%100=0 THEN 'คำค้นภาษาไทย '||n ELSE 'บุ๊กมาร์ก '||n END,
 'บันทึกสมมติ '||n,1+(n-1)%?,n%2,n%3=0,?-n,
 CASE WHEN n%20=1 THEN ? ELSE NULL END,'seed-'||n
FROM seq`,
			size,
			fixtureOwner,
			folderCount,
			now,
			now,
		),
		sql(
			e,
			"INSERT INTO tags(id,owner_id,name) VALUES(1,?,?),(2,?,'อ้างอิง')",
			fixtureOwner,
			popularTag,
			fixtureOwner,
		),
		sql(e, "INSERT INTO bookmark_tags SELECT id,1 FROM bookmarks WHERE id%5<3"),
		sql(e, "INSERT INTO bookmark_tags SELECT id,2 FROM bookmarks WHERE id%5=0"),
		sql(
			e,
			"INSERT INTO settings(owner_id,automation) VALUES(?,1)",
			fixtureOwner,
		),
		sql(
			e,
			`INSERT INTO jobs(job_key,owner_id,kind,payload,due,state)
SELECT 'seed-'||id,owner_id,'metadata','{}',?,
CASE WHEN id%200=0 THEN 'pending' ELSE 'done' END FROM bookmarks WHERE id%10=0`,
			future,
		),
		sql(
			e,
			`INSERT INTO reminders(owner_id,bookmark_id,due)
SELECT owner_id,id,? FROM bookmarks WHERE id%100=0`,
			future,
		),
		sql(
			e,
			"INSERT INTO feeds(owner_id,url,due) VALUES(?,'https://feed.invalid/rss',?)",
			fixtureOwner,
			future,
		),
		sql(
			e,
			"INSERT INTO processed_updates(update_id,nonce,created_at) SELECT id,'done',? FROM bookmarks WHERE id%10=0",
			now,
		),
		sql(
			e,
			`INSERT INTO delivery_log(occurrence,owner_id,status,updated,lease)
SELECT 'seed-'||id,owner_id,'sent',?,0 FROM bookmarks WHERE id%100=0`,
			now,
		),
		sql(
			e,
			"INSERT INTO opens(owner_id,bookmark_id,opened) SELECT owner_id,id,? FROM bookmarks WHERE id%10=0",
			now,
		),
		sql(
			e,
			`INSERT INTO feed_items(feed_id,guid,url)
SELECT 1,'seed-'||id,original_url FROM bookmarks WHERE id%100=0`,
		),
		sql(
			e,
			"INSERT INTO ai_cache(owner_id,hash,result) SELECT owner_id,'seed-'||id,'{}' FROM bookmarks WHERE id%100=0",
		),
	]);

	return { folderCount, active: size - size / 20 };
}

function percentile(values: number[], p: number) {
	const sorted = values.toSorted((a, b) => a - b);
	const rank = Math.ceil(sorted.length * p);
	return sorted[rank - 1];
}

function range(values: (number | null)[]) {
	if (values.includes(null)) return null;
	const observed = values.filter((value) => value !== null);
	return [Math.min(...observed), Math.max(...observed)];
}

async function explain(db: D1Database, sample: Sample) {
	const seen = new Set<string>();
	const plans = [];
	for (const { statement, parameters } of sample.queries) {
		if (seen.has(statement)) continue;
		seen.add(statement);
		const { results } = await db
			.prepare("EXPLAIN QUERY PLAN " + statement)
			.bind(...parameters)
			.all<{ detail: string }>();
		plans.push({ statement, plan: results.map(({ detail }) => detail) });
	}
	return plans;
}

type RequestApi = <T>(
	path: string,
	init?: RequestInit,
	status?: number,
) => Promise<T>;
type Scenario = {
	name: string;
	run(request: RequestApi, env: Env, iteration: number): Promise<void>;
	setup?(iteration: number): Promise<unknown>;
};

async function benchmark(size: number) {
	const mf = new Miniflare({
		modules: true,
		script: "export default {fetch(){return new Response()}}",
		d1Databases: ["DB"],
	});
	let sample: Sample | undefined;
	const realFetch = globalThis.fetch;
	const blocked: string[] = [];
	// Run the actual Worker webhook/Shortcut/REST handlers without external I/O.
	globalThis.fetch = async (input, init) => {
		if (
			String(input) === "https://api.telegram.org/botfixture/sendMessage" &&
			init?.method === "POST"
		) {
			assert.ok(sample);
			sample.telegramCalls++;
			return Response.json({ ok: true });
		}
		blocked.push("unexpected fetch");
		throw Error("Unexpected fetch in local benchmark");
	};

	try {
		const db = (await mf.getD1Database("DB")) as unknown as D1Database;
		await migrate(db, migrations);
		const env: Env = {
			DB: db,
			OWNER_TELEGRAM_ID: fixtureOwner,
			TELEGRAM_BOT_TOKEN: "fixture",
			WEBHOOK_SECRET: "benchmark",
			AI_PROVIDER: "none",
			AI_MODEL: "",
			ALLOW_OPENAI: "false",
			OPENAI_MONTHLY_CAP_USD: "0",
			OPENAI_TOTAL_CAP_USD: "0",
			OPENAI_STOP_AT: "",
			AI_DAILY_CALLS: "0",
			FETCH_ALLOWLIST: "",
			PUBLIC_BASE_URL: base,
		};
		const { folderCount, active } = await seed(env, size);
		const retention = await db
			.prepare(`SELECT
			(SELECT count(*) FROM jobs) jobs,
			(SELECT count(*) FROM processed_updates) processed_updates,
			(SELECT count(*) FROM delivery_log) delivery_log,
			(SELECT count(*) FROM opens) opens,
			(SELECT count(*) FROM feed_items) feed_items,
			(SELECT count(*) FROM ai_cache) ai_cache`)
			.first();
		const login = await app.request(
			base + "/api/session",
			{ method: "POST", headers: { Origin: base }, body: signed() },
			env,
		);
		assert.equal(login.status, 200);
		const { token } = (await login.json()) as { token: string };
		const shortcutToken = "mcsc_" + "a".repeat(64);
		await sql(
			env,
			`INSERT INTO shortcut_tokens(user_id,token_hash,scope,created_at,expires_at)
VALUES(?,?,'shortcut:save',?,?)`,
			fixtureOwner,
			await hash(shortcutToken),
			Date.now(),
			Date.now() + day,
		).run();

		const deepPage = Math.ceil(active / 10);
		const absent = encodeURIComponent("ไม่มีคำนี้");
		const hit = encodeURIComponent("คำค้นภาษาไทย");
		const tag = encodeURIComponent(popularTag);
		const jsonPost = (body: unknown): RequestInit => ({
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
		const importItems = (iteration: number): Item[] =>
			Array.from({ length: 10 }, (_, id) => ({
				original_url: `https://import.example/${iteration}/${id}`,
				title: `นำเข้าบุ๊กมาร์ก ${id}`,
				note: "ข้อความไทย".repeat(15),
				path: [folderName, "ทดสอบนำเข้า", "ระดับสาม"],
				tags: ["นำเข้า", "ข้อมูลสมมติ"],
				favorite: 0,
				is_read: 0,
				created_at: 1_700_000_000_000,
				deleted_at: null,
				summary: null,
			}));

		const scenarios: Scenario[] = [
			{
				name: "library-first-load",
				async run(request) {
					await Promise.all([
						request("/api/folders").then((value) =>
							assert.equal((value as unknown[]).length, folderCount),
						),
						request("/api/tags"),
						request("/api/bookmarks?paged=1&view=library&rediscovery=1"),
					]);
				},
			},
			{
				name: "bookmarks-first-page",
				async run(request) {
					assert.equal((await request<unknown[]>("/api/bookmarks")).length, 10);
				},
			},
			{
				name: "search-hit",
				async run(request) {
					assert.equal(
						(await request<unknown[]>("/api/bookmarks?q=" + hit)).length,
						Math.min(10, size / 100),
					);
				},
			},
			{
				name: "search-miss",
				async run(request) {
					assert.equal(
						(await request<unknown[]>("/api/bookmarks?q=" + absent)).length,
						0,
					);
				},
			},
			{
				name: "popular-tag",
				async run(request) {
					assert.equal(
						(await request<unknown[]>("/api/bookmarks?tag=" + tag)).length,
						10,
					);
				},
			},
			{
				name: "deep-page",
				async run(request) {
					assert.equal(
						(await request<unknown[]>("/api/bookmarks?page=" + deepPage))
							.length,
						active - (deepPage - 1) * 10,
					);
				},
			},
			{
				name: "random",
				async run(request) {
					assert.equal(
						(await request<unknown[]>("/api/bookmarks?view=random")).length,
						1,
					);
				},
			},
			{
				name: "settings-view",
				async run(request) {
					await request("/api/settings");
				},
			},
			{
				name: "refresh-after-favorite",
				async run(request) {
					await Promise.all([
						...(beforeD4
							? [request("/api/folders"), request("/api/tags")]
							: []),
						request("/api/bookmarks?paged=1&view=library&rediscovery=1"),
					]);
				},
			},
			{
				name: "backup-page",
				async run(request) {
					const result = await request<{ items: Item[]; next: number }>(
						"/api/export?after=0",
					);
					assert.equal(result.items.length, 10);
					assert.equal(result.next, size - 9);
				},
			},
			{
				name: "idle-cron",
				async run(_request, measured) {
					await worker.scheduled(
						{ cron: "*/5 * * * *", scheduledTime: Date.now(), noRetry() {} },
						measured,
					);
				},
			},
			{
				name: "v2-deep-cursor",
				async run(request) {
					const page = await request<{ items: Item[]; hasMore: boolean }>(
						"/api/bookmarks?paged=1&cursor=11",
					);
					assert.equal(page.items.length, 9);
					assert.equal(page.hasMore, false);
				},
			},
			{
				name: "v2-export-first-part",
				async run(request) {
					const part = await request<{ items: Item[]; next: number }>(
						"/api/export?part=1",
					);
					assert.equal(part.items.length, 10);
					assert.equal(part.next, 2);
				},
			},
			{
				name: "cron-one-reminder",
				setup: () =>
					sql(
						env,
						"INSERT INTO reminders(owner_id,bookmark_id,due) VALUES(?,2,?)",
						fixtureOwner,
						Date.now() - 1000,
					).run(),
				async run(_request, measured) {
					await worker.scheduled(
						{ cron: "*/5 * * * *", scheduledTime: Date.now(), noRetry() {} },
						measured,
					);
					assert.equal(sample?.telegramCalls, 1);
				},
			},
			{
				name: "import-preview",
				async run(request, _measured, iteration) {
					const result = await request<{ added: number }>(
						"/api/import",
						jsonPost({
							items: importItems(iteration),
							version: 1,
							commit: false,
						}),
					);
					assert.equal(result.added, 10);
				},
			},
			{
				name: "import-commit",
				async run(request, _measured, iteration) {
					const result = await request<{ added: number }>(
						"/api/import",
						jsonPost({
							items: importItems(iteration),
							version: 1,
							commit: true,
						}),
					);
					assert.equal(result.added, 10);
				},
			},
			{
				name: "shortcut-capture",
				setup: () => sql(env, "UPDATE shortcut_tokens SET attempts=0").run(),
				async run(request, _measured, iteration) {
					const options = jsonPost({
						source: "ios_shortcut",
						content: `https://capture.example/${iteration}`,
					});
					const headers = new Headers(options.headers);
					headers.set("Authorization", "Bearer " + shortcutToken);
					const result = await request<{ data: { status: string } }>(
						"/api/shortcut/save",
						{ ...options, headers },
					);
					assert.equal(result.data.status, "saved");
				},
			},
			{
				name: "telegram-capture",
				async run(request, _measured, iteration) {
					const options = jsonPost({
						update_id: 100_000 + iteration,
						message: {
							text: `https://telegram-capture.example/${iteration}`,
							chat: { type: "private", id: 123 },
							from: { id: 123 },
						},
					});
					const headers = new Headers(options.headers);
					headers.set("X-Telegram-Bot-Api-Secret-Token", "benchmark");
					await request("/telegram/webhook", { ...options, headers }, 204);
				},
			},
		];

		const reports = [];
		for (const scenario of scenarios) {
			console.error(size, scenario.name);
			const samples = [];
			for (let iteration = 0; iteration < warmups + rounds; iteration++) {
				await scenario.setup?.(iteration);
				const current: Sample = {
					ms: 0,
					requests: 0,
					telegramCalls: 0,
					d1Calls: 0,
					queries: [],
					rowsRead: 0,
					rowsWritten: 0,
				};
				sample = current;
				const measured = { ...env, DB: instrument(db, current) };
				const request: RequestApi = async <T>(
					path: string,
					init?: RequestInit,
					status = 200,
				) => {
					current.requests++;
					const headers = new Headers(init?.headers);
					if (path !== "/api/shortcut/save" && path !== "/telegram/webhook") {
						headers.set("Authorization", "Bearer " + token);
						if (init?.method === "POST") headers.set("Origin", base);
					}

					const pending: Promise<unknown>[] = [];
					const response = await app.request(
						base + path,
						{ ...init, headers },
						measured,
						{
							waitUntil(task: Promise<unknown>) {
								pending.push(task);
							},
						} as ExecutionContext,
					);
					assert.equal(response.status, status, path);
					const value = response.body ? await response.json<T>() : undefined;
					await Promise.all(pending);
					return value as T;
				};

				const start = performance.now();
				await scenario.run(request, measured, iteration);
				current.ms = performance.now() - start;
				if (iteration >= warmups) samples.push(current);
			}

			const times = samples.map((entry) => entry.ms);
			reports.push({
				scenario: scenario.name,
				p50Ms: percentile(times, 0.5),
				p95Ms: percentile(times, 0.95),
				httpRequests: range(samples.map((entry) => entry.requests)),
				mockTelegramCalls: range(samples.map((entry) => entry.telegramCalls)),
				d1Calls: range(samples.map((entry) => entry.d1Calls)),
				sqlStatements: range(samples.map((entry) => entry.queries.length)),
				rowsRead: range(samples.map((entry) => entry.rowsRead)),
				rowsWritten: range(samples.map((entry) => entry.rowsWritten)),
				plans: await explain(db, samples[0]),
			});
		}

		assert.equal(blocked.length, 0, "unexpected network calls");
		return { size, folderCount, deepPage, retention, reports };
	} finally {
		globalThis.fetch = realFetch;
		await mf.dispose();
	}
}

const results = [];
for (const size of sizes) results.push(await benchmark(size));
console.log(
	JSON.stringify({ node: process.version, warmups, rounds, results }, null, 2),
);
