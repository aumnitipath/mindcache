import assert from "node:assert/strict";
import test from "node:test";
import { fixture } from "./db";
import { job, sql } from "../api/database/db";
import worker from "../api/index";
import { automation, cron } from "../api/modules/automation/automation";
import { feedItems, partialFeed, poll } from "../api/modules/automation/feeds";
import { Delivery } from "../api/integrations/telegram/transport";
import { list, listPage } from "../api/modules/bookmarks/queries";
import { backup } from "../api/modules/bookmarks/backup";

const controller = { cron: "*/5 * * * *", scheduledTime: 1, noRetry() {} };

test("scheduled still drains one job after cron failure, logging only counters and category", async (t) => {
	const e = await fixture();
	await job(e, "one", "metadata", { id: 1 }, 0).run();
	await job(e, "two", "metadata", { id: 2 }, 0).run();
	const prepare = e.DB.prepare.bind(e.DB);
	const messages: unknown[] = [];
	t.mock.method(console, "error", (...args: unknown[]) =>
		messages.push(...args),
	);
	const DB = new Proxy(e.DB, {
		get(target, key) {
			if (key !== "prepare") return Reflect.get(target, key);
			return (s: string) => {
				if (s.startsWith("INSERT OR IGNORE INTO settings"))
					throw Error("private body");
				return prepare(s);
			};
		},
	});
	await assert.rejects(worker.scheduled(controller, { ...e, DB }), /scheduled/);
	assert.equal(await sql(e, "SELECT sum(attempts) n FROM jobs").first("n"), 1);
	assert.deepEqual(messages, [
		{ task: "cron", error: "unexpected", failures: 1 },
	]);
});

test("partial RSS preserves conditional requests, 429 delivery and duplicate protection", async (t) => {
	const e = await fixture();
	const now = Date.now();
	e.FETCH_ALLOWLIST = "good.com";
	await automation(
		e,
		"/rss",
		"add https://good.com/feed Inbox",
		async () => {},
		now,
	);
	let reads = 0;
	const xml =
		"<feed>" +
		Array.from(
			{ length: 21 },
			(_, i) => '<entry><link href="https://good.com/' + i + '"/></entry>',
		).join("") +
		"</feed>";
	const headers: (string | null)[] = [];
	t.mock.method(globalThis, "fetch", async (raw: string, init: RequestInit) => {
		if (raw.startsWith("https://cloudflare-dns.com/"))
			return Response.json({
				Status: 0,
				Answer: [{ type: 1, data: "1.1.1.1" }],
			});
		assert.equal(raw, "https://good.com/feed");
		headers.push(new Headers(init.headers).get("If-None-Match"));
		reads++;
		if (reads === 2) return new Response(null, { status: 304 });
		if (reads === 3) await automation(e, "/automation", "off", async () => {});
		return new Response(reads === 1 ? xml : xml.replace("/0", "/new"), {
			headers: { "Content-Type": "application/xml", etag: "v" + reads },
		});
	});
	const sent: string[] = [];
	const send = async (s: string) => {
		sent.push(s);
		if (sent.length === 1) throw new Delivery("retry:300");
	};
	await cron(e, send, now);
	assert.match(sent[0] ?? "", /บางส่วน.*20/);
	await cron(e, send, now + 299999);
	assert.equal(sent.length, 1);
	await cron(e, send, now + 300000);
	assert.deepEqual(sent, [sent[0], sent[0]]);
	assert.equal(reads, 1);
	await cron(e, send, now + 4000000);
	assert.equal(sent.length, 2);
	await cron(e, send, now + 8000000);
	assert.deepEqual(headers, [null, "v1", "v1"]);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM feed_items").first("n"),
		20,
	);
	assert.equal(await sql(e, "SELECT count(*) n FROM bookmarks").first("n"), 0);
	assert.equal(await sql(e, "SELECT etag FROM feeds").first("etag"), "v1");
	await automation(e, "/automation", "on", async () => {});
	await cron(e, send, now + 8400000);
	assert.equal(await sql(e, "SELECT count(*) n FROM bookmarks").first("n"), 1);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM feed_items").first("n"),
		21,
	);
	assert.equal(sent.length, 3);
	await cron(e, send, now + 12_100_000);
	assert.equal(reads, 5);
	assert.equal(sent.length, 3);
	await automation(e, "/rss", "list", send);
	assert.match(sent[3], /ไม่เกิน 20/);
});

test("random selection and backup avoid scanning unrelated rows and preserve paths", async () => {
	const e = await fixture();
	await sql(
		e,
		"INSERT INTO folders VALUES(1,'123','แม่',NULL,1),(2,'123','ลูก',1,1),(3,'456','อื่น',NULL,1)",
	).run();
	await sql(
		e,
		"WITH RECURSIVE n(x) AS (SELECT 4 UNION ALL SELECT x+1 FROM n WHERE x<1000) INSERT INTO folders(owner_id,name) SELECT '123',x FROM n",
	).run();
	await sql(
		e,
		`WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<1000)
	INSERT INTO bookmarks(owner_id,title,original_url,canonical_url,folder_id,created_at,stamp,deleted_at)
	SELECT iif(x=999,'456','123'),'ชื่อ'||x,'https://good.com/'||x,x,iif(x=999,3,2),x,x,iif(x=1000,1,NULL) FROM n`,
	).run();
	const prepare = e.DB.prepare.bind(e.DB);
	let reads = 0;
	const measured = {
		...e,
		DB: new Proxy(e.DB, {
			get(target, key) {
				if (key !== "prepare") return Reflect.get(target, key);
				return (s: string) => {
					const statement = prepare(s);
					return {
						...statement,
						bind(...args: unknown[]) {
							const bound = statement.bind(...args);
							return {
								...bound,
								first: bound.first.bind(bound),
								async all<T>() {
									const result = await bound.all<T>();
									reads += result.meta.rows_read;
									return result;
								},
							};
						},
					};
				};
			},
		}),
	};
	const data = await backup(measured);
	assert.equal(data.items.length, 10);
	assert.ok(data.items.every((i) => i.path.join("/") === "แม่/ลูก"));
	assert.ok(reads < 150, "backup reads " + reads);
	reads = 0;
	const random = await listPage(measured, { view: "random" });
	assert.equal(random.items.length, 1);
	assert.ok(random.items[0].id < 999);
	assert.equal(random.hasMore, false);
	assert.ok(reads < 150, "random reads " + reads);
	assert.equal(
		(await list(e, { view: "random", q: "ชื่อ998", folder: 2 }))[0].id,
		998,
	);
	assert.deepEqual(await list(e, { view: "random", folder: 3 }), []);
});

test("webhook acknowledges first and reports rejected waitUntil work without private data", async (t) => {
	const e = await fixture();
	const tasks: Promise<unknown>[] = [];
	const errors: unknown[] = [];
	t.mock.method(console, "error", (...args: unknown[]) => errors.push(...args));
	t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true }));
	const DB = new Proxy(e.DB, {
		get(target, key) {
			if (key !== "prepare") return Reflect.get(target, key);
			return (statement: string) => {
				if (statement.startsWith("UPDATE jobs SET worker"))
					throw Error("secret input");
				return target.prepare(statement);
			};
		},
	});
	const response = await worker.fetch(
		new Request(e.PUBLIC_BASE_URL + "/telegram/webhook", {
			method: "POST",
			headers: { "X-Telegram-Bot-Api-Secret-Token": e.WEBHOOK_SECRET },
			body: JSON.stringify({
				update_id: 12,
				message: {
					chat: { type: "private", id: 123 },
					from: { id: 123 },
					text: "/help",
				},
			}),
		}),
		{ ...e, DB },
		{
			waitUntil(task: Promise<unknown>) {
				tasks.push(task);
			},
		} as ExecutionContext,
	);
	assert.equal(response.status, 204);
	assert.equal(tasks.length, 1);
	await Promise.all(tasks);
	assert.deepEqual(errors, [
		{ task: "webhook-drain", error: "unexpected", failures: 1 },
	]);
});

test("automation off between reading settings and expiring a bookmark preserves it", async () => {
	const e = await fixture();
	await sql(e, "INSERT INTO settings(owner_id) VALUES('123')").run();
	await sql(
		e,
		"INSERT INTO folders(owner_id,name) VALUES('123','Inbox')",
	).run();
	await sql(
		e,
		`INSERT INTO bookmarks(owner_id,title,original_url,canonical_url,folder_id,created_at,stamp,expire_at)
		VALUES('123','test','https://good.com/1','key',1,1,'test',10)`,
	).run();
	const read = () =>
		sql(
			e,
			"SELECT deleted_at,expire_at,version FROM bookmarks WHERE id=1",
		).first();
	const before = await read();
	let paused = false;
	const DB = new Proxy(e.DB, {
		get(target, key) {
			if (key !== "prepare") return Reflect.get(target, key);
			return (statement: string) => {
				const prepared = target.prepare(statement);
				if (!statement.startsWith("UPDATE bookmarks SET deleted_at"))
					return prepared;
				return {
					bind(...args: unknown[]) {
						const bound = prepared.bind(...args);
						return {
							async run() {
								await automation(e, "/automation", "off", async () => {});
								paused = true;
								return bound.run();
							},
						};
					},
				};
			};
		},
	});
	await cron({ ...e, DB }, async () => assert.fail(), 100);
	assert.equal(paused, true);
	assert.deepEqual(await read(), before);
	await automation(e, "/automation", "on", async () => {});
	await cron(e, async () => assert.fail(), 200);
	assert.deepEqual(await read(), {
		deleted_at: 200,
		expire_at: null,
		version: 2,
	});
});

test("prefixed Atom retains new entries, partial status and ETag across 304", async (t) => {
	const atom = (count: number, prefix: string) =>
		'<feed xmlns="http://www.w3.org/2005/Atom" xmlns:atom="http://www.w3.org/2005/Atom">' +
		Array.from({ length: count }, (_, i) => {
			const id = count - i;
			return `<${prefix}entry><${prefix}id>id-${id}</${prefix}id><${prefix}title>ข่าว ${id}</${prefix}title><${prefix}link href="https://good.com/${id}"/></${prefix}entry>`;
		}).join("") +
		"</feed>";
	for (const count of [19, 20, 21]) {
		const entries = feedItems(atom(count, "atom:"));
		assert.deepEqual(entries, feedItems(atom(count, "")));
		assert.equal(entries.length, Math.min(count, 20));
	}
	const e = await fixture();
	const now = Date.now();
	e.FETCH_ALLOWLIST = "good.com";
	await automation(
		e,
		"/rss",
		"add https://good.com/rss Inbox",
		async () => {},
		now,
	);
	const headers: (string | null)[] = [];
	t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
		if (url.startsWith("https://cloudflare-dns.com/"))
			return Response.json({
				Status: 0,
				Answer: [{ type: 1, data: "1.1.1.1" }],
			});
		assert.equal(url, "https://good.com/rss");
		headers.push(new Headers(init.headers).get("If-None-Match"));
		if (headers.length === 3) return new Response(null, { status: 304 });
		const count = headers.length === 1 ? 19 : 21;
		return new Response(atom(count, "atom:"), {
			headers: { "Content-Type": "application/atom+xml", etag: `"v${count}"` },
		});
	});
	assert.equal((await poll(e, 1, now)).count, 0);
	const next = await poll(e, 1, now);
	assert.equal(next.count, 2);
	assert.equal(next.partial, true);
	assert.equal((await poll(e, 1, now)).changed, false);
	assert.deepEqual(headers, [null, '"v19"', '"v21"']);
	assert.deepEqual(await sql(e, "SELECT seeded,etag FROM feeds").first(), {
		seeded: partialFeed,
		etag: '"v21"',
	});
	assert.equal(
		await sql(e, "SELECT count(*) n FROM feed_items").first("n"),
		21,
	);
	assert.deepEqual(
		(await sql(e, "SELECT title FROM bookmarks ORDER BY title").all()).results,
		[{ title: "ข่าว 20" }, { title: "ข่าว 21" }],
	);
});

test("a 21st link after 20 known links reports partial once across repeated 200 and 304", async (t) => {
	const e = await fixture();
	const now = Date.now();
	e.FETCH_ALLOWLIST = "good.com";
	await automation(
		e,
		"/rss",
		"add https://good.com/rss Inbox",
		async () => {},
		now,
	);
	let poll = 0;
	const headers: (string | null)[] = [];
	t.mock.method(globalThis, "fetch", async (raw: string, init: RequestInit) => {
		if (raw.startsWith("https://cloudflare-dns.com/"))
			return Response.json({
				Status: 0,
				Answer: [{ type: 1, data: "1.1.1.1" }],
			});
		assert.equal(raw, "https://good.com/rss");
		headers.push(new Headers(init.headers).get("If-None-Match"));
		poll++;
		if (poll === 4) return new Response(null, { status: 304 });
		const partial = poll === 2 || poll === 3;
		const xml =
			"<feed>" +
			Array.from(
				{ length: partial ? 21 : 20 },
				(_, i) => '<entry><link href="https://good.com/' + i + '"/></entry>',
			).join("") +
			"</feed>";
		return new Response(xml, {
			headers: {
				"Content-Type": "application/xml",
				etag: partial ? "long" : "short",
			},
		});
	});
	const sent: string[] = [];
	const send = async (s: string) => {
		sent.push(s);
	};
	for (let i = 0; i < 4; i++) await cron(e, send, now + i * 3600000);
	assert.equal(sent.length, 1);
	assert.match(sent[0], /บางส่วน.*20/);
	assert.deepEqual(headers, [null, "short", "long", "long"]);
	await automation(e, "/rss", "list", send);
	assert.match(sent[1], /บางส่วน/);
	await cron(e, send, now + 4 * 3600000);
	await automation(e, "/rss", "list", send);
	assert.doesNotMatch(sent[2], /บางส่วน/);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM feed_items").first("n"),
		20,
	);
	assert.equal(await sql(e, "SELECT count(*) n FROM bookmarks").first("n"), 0);
});
