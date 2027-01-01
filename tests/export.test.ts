import assert from "node:assert/strict";
import test from "node:test";
import type { Item } from "../shared/bookmarks";
import { type Env, hash, job, sql } from "../api/database/db";
import { drain } from "../api/jobs/queue";
import worker from "../api/index";
import { Delivery, type SendBot } from "../api/integrations/telegram/transport";
import { Invalid } from "../shared/validation";
import {
	cleanupExports,
	exportPage,
	type ExportPage,
	startExport,
} from "../api/modules/bookmarks/export";
import { backup, csv } from "../api/modules/bookmarks/backup";
import { merge } from "../api/modules/bookmarks/writes";
import { fixture, migrate, migrations } from "./db";

const item = (id: number): Item => ({
	original_url: "https://fixture.example/" + id,
	title: "ชื่อ " + id,
	path: ["แม่", "ลูก"],
	note: "โน้ต " + id,
	tags: ["ภาษาไทย"],
	favorite: id % 2,
	is_read: (id + 1) % 2,
	created_at: 1700000000000 + id,
	deleted_at: id % 3 ? null : 1700000001000 + id,
	summary: "สรุป " + id,
});

async function seed(e: Env, count: number) {
	const items = Array.from({ length: count }, (_, i) => item(i + 1));
	for (let i = 0; i < count; i += 10)
		await merge(e, items.slice(i, i + 10), true);
	return items.reverse();
}

test("exactly ten bookmarks have no empty trailing page", async () => {
	const e = await fixture();
	const expected = await seed(e, 10);
	assert.deepEqual(await backup(e), {
		version: 1,
		items: expected,
		next: null,
	});
});

test("inserting after the first export job must never replace a bookmark in a completed backup", async () => {
	const e = await fixture();
	await seed(e, 11);
	await job(e, "export:1", "export", { part: 1 }).run();
	const files: Item[] = [];
	const messages: string[] = [];
	const send = async (
		data: string,
		_keys?: unknown,
		_callback?: string,
		file?: string,
	) => {
		if (file?.endsWith(".json")) files.push(...JSON.parse(data).items);
		if (!file) messages.push(data);
	};
	const now = Date.now() + 10000;
	await drain(e, send, now, 1);
	await merge(e, [item(12)], true);
	await drain(e, send, now, 20);
	assert.deepEqual(files, []);
	assert.deepEqual(messages, ["ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่"]);
});

test("JSON and CSV must not silently disagree after an edit between sends", async () => {
	const e = await fixture();
	await seed(e, 1);
	await job(e, "export:1", "export", { part: 1 }).run();
	const files: string[] = [];
	const messages: string[] = [];
	await drain(
		e,
		async (data, _keys, _callback, file) => {
			if (!file) messages.push(data);
			if (file?.endsWith(".json")) {
				files.push(data);
				await sql(
					e,
					"UPDATE bookmarks SET note=? WHERE owner_id=? AND id=?",
					"โน้ตใหม่",
					"123",
					1,
				).run();
			}
			if (file?.endsWith(".csv")) files.push(data);
		},
		Date.now() + 10000,
		20,
	);
	assert.equal(files.length, 1);
	assert.deepEqual(messages, ["ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่"]);
});

test("version 1 export round trip for both channels at page boundaries", async () => {
	const e = await fixture();
	const restored = await fixture();
	for (const count of [0, 1, 9, 10, 11, 20, 21]) {
		await sql(e, "DELETE FROM bookmarks WHERE owner_id=?", "123").run();
		await sql(restored, "DELETE FROM bookmarks WHERE owner_id=?", "123").run();
		const expected = await seed(e, count);
		const first = await exportPage(e);
		const pages = [first];
		let page = first;
		while (page.next) {
			page = await exportPage(e, first.run, page.next);
			pages.push(page);
		}
		assert.deepEqual(
			pages.flatMap((p) => p.items),
			expected,
		);
		assert.equal(pages.length, Math.max(1, Math.ceil(count / 10)));
		const checksums = [];
		for (const entry of pages) {
			const { checksum, manifest: _manifest, ...content } = entry;
			assert.equal(await hash(JSON.stringify(content)), checksum);
			if (entry.items.length) {
				checksums.push(checksum);
				assert.equal(
					await merge(restored, entry.items, true),
					entry.items.length,
				);
			}
		}
		assert.deepEqual(page.manifest, {
			run: first.run,
			parts: checksums.length,
			items: count,
			checksums,
		});
		assert.deepEqual(await exportPage(e, first.run, page.part), page);

		const key = "export:" + count;
		await job(e, key, "export", { part: 1 }).run();
		const messages: Record<string, string> = {};
		const capture: SendBot = async (text, _keys, _callback, file) => {
			assert.ok(file);
			assert.ok(!Object.hasOwn(messages, file));
			messages[file] = text;
		};
		await drain(e, capture, Date.now() + 10000, 32);
		const run = await sql(
			e,
			"SELECT run_id FROM export_runs WHERE owner_id=? AND bot_key=?",
			"123",
			key,
		).first<string>("run_id");
		assert.ok(run);
		const botChecksums = [];
		for (const ix of checksums.keys()) {
			const part = ix + 1;
			const name: string = "mindcache-" + run + "-" + part;
			const { checksum, ...content } = JSON.parse(
				messages[name + ".json"],
			) as ExportPage;
			assert.deepEqual(content.items, expected.slice(ix * 10, part * 10));
			assert.equal(content.next, part < checksums.length ? part + 1 : null);
			assert.equal(content.run, run);
			assert.equal(await hash(JSON.stringify(content)), checksum);
			assert.equal(messages[name + ".csv"], csv(content.items));
			botChecksums.push(checksum);
		}
		assert.deepEqual(
			JSON.parse(messages["mindcache-" + run + "-manifest.txt"]),
			{
				run,
				parts: checksums.length,
				items: count,
				checksums: botChecksums,
			},
		);
		assert.equal(Object.keys(messages).length, checksums.length * 2 + 1);
		assert.deepEqual(
			await sql(
				e,
				`SELECT status,(SELECT count(payload) FROM export_parts p WHERE p.owner_id=r.owner_id AND p.run_id=r.run_id) payloads
FROM export_runs r WHERE r.owner_id=? AND r.run_id=?`,
				"123",
				run,
			).first(),
			{ status: "complete", payloads: 0 },
		);
	}
});

test("run detects purge, tag relations, tag names and reparented folders, and enforces owner and expiry", async (t) => {
	const e = await fixture();
	await seed(e, 21);
	await sql(
		e,
		"INSERT INTO folders(owner_id,name) VALUES(?,?)",
		"123",
		"โฟลเดอร์ปลายทาง",
	).run();
	const changes = [
		"DELETE FROM bookmarks WHERE id=1",
		"DELETE FROM bookmark_tags WHERE bookmark_id=2",
		"UPDATE tags SET name='แท็กใหม่' WHERE owner_id='123'",
		"UPDATE folders SET parent_id=(SELECT id FROM folders WHERE owner_id='123' AND name='โฟลเดอร์ปลายทาง') WHERE owner_id='123' AND name='ลูก'",
	];
	for (const statement of changes) {
		const page = await exportPage(e);
		assert.equal(page.next, 2);
		await assert.rejects(
			exportPage({ ...e, OWNER_TELEGRAM_ID: "456" }, page.run, 2),
			Invalid,
		);
		await assert.rejects(exportPage(e, page.run, 3), Invalid);
		await e.DB.prepare(statement).run();
		await assert.rejects(exportPage(e, page.run, 2), Invalid);
	}
	const page = await exportPage(e);
	assert.equal(page.next, 2);
	t.mock.method(Date, "now", () => 2_000_000_000_000);
	await assert.rejects(exportPage(e, page.run, 2), Invalid);
	await cleanupExports(e);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM export_runs").first("n"),
		0,
	);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM export_parts").first("n"),
		0,
	);
});

for (const rateLimited of [false, true]) {
	test(
		"exhausted export scheduling retries clear the part and notify once, 429=" +
			rateLimited,
		async () => {
			const e = await fixture();
			await seed(e, 1);
			await job(e, "export:5", "export", { part: 1 }).run();
			await sql(
				e,
				`CREATE TRIGGER fail_schedule BEFORE INSERT ON jobs WHEN NEW.kind='document'
	BEGIN SELECT RAISE(ABORT,'fixture'); END`,
			).run();
			const now = Date.now() + 10000;
			const sent: string[] = [];
			let attempts = 0;
			const send: SendBot = async (text) => {
				attempts++;
				if (rateLimited && attempts === 1) throw new Delivery("retry:300");
				sent.push(text);
			};
			for (let n = 0; n < 2; n++) {
				await drain(e, send, now + n * 300000, 10);
				assert.deepEqual(sent, []);
				assert.equal(
					await sql(e, "SELECT count(payload) n FROM export_parts").first("n"),
					1,
				);
			}
			await drain(e, send, now + 600000, 10);
			await drain(e, send, now + 899999, 10);
			assert.equal(attempts, 1);
			await drain(e, send, now + 1200000, 10);
			assert.equal(attempts, rateLimited ? 2 : 1);
			assert.deepEqual(sent, ["ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่"]);
			assert.equal(
				await sql(e, "SELECT status FROM export_runs").first("status"),
				"failed",
			);
			assert.equal(
				await sql(e, "SELECT count(payload) n FROM export_parts").first("n"),
				0,
			);
		},
	);
}

test("pending V1 JSON, CSV and continuation cannot mix snapshots or send multiple notices", async () => {
	const e = await fixture();
	await seed(e, 1);
	await e.DB.batch([
		job(e, "export:7.json", "document", { part: 1, ext: "json" }),
		job(e, "export:7.csv", "document", { part: 1, ext: "csv" }),
		job(e, "export:7/4", "export", { part: 2, after: 4 }),
	]);
	const sent: string[] = [];
	await drain(
		e,
		async (text, _buttons, _callback, file) => {
			sent.push(file ?? text);
		},
		Date.now() + 10000,
		10,
	);
	assert.deepEqual(sent, ["ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่"]);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM export_runs").first("n"),
		0,
	);
});

test("expired V1 sending leases notify once without resending documents or touching another owner", async (t) => {
	const e = await fixture();
	for (const ext of ["json", "csv"]) {
		await job(e, "export:9." + ext, "document", { part: 1, ext }).run();
	}
	await job({ ...e, OWNER_TELEGRAM_ID: "456" }, "export:10.json", "document", {
		part: 1,
		ext: "json",
	}).run();
	await sql(e, "UPDATE jobs SET state='sending',lease=1").run();
	const messages: string[] = [];
	t.mock.method(
		globalThis,
		"fetch",
		async (_url: unknown, init: RequestInit) => {
			messages.push(String(init.body));
			return Response.json({ ok: true });
		},
	);
	const controller = {
		cron: "*/5 * * * *",
		scheduledTime: Date.now(),
		noRetry() {},
	};
	await worker.scheduled(controller, e);
	await worker.scheduled(controller, e);
	assert.equal(messages.length, 1);
	assert.equal(JSON.parse(messages[0]).text, "ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่");
	assert.equal(
		await sql(
			e,
			"SELECT count(*) n FROM jobs WHERE state='unknown' AND owner_id='123'",
		).first("n"),
		2,
	);
	assert.equal(
		await sql(e, "SELECT state FROM jobs WHERE owner_id='456'").first("state"),
		"sending",
	);
});

test("a manifest timeout cannot be retried and closes the run as unknown", async () => {
	const e = await fixture();
	await seed(e, 1);
	await job(e, "export:2", "export", { part: 1 }).run();
	const now = Date.now() + 10000;
	const sent: string[] = [];
	const capture: SendBot = async (text, _keys, _callback, file) => {
		sent.push(file ?? text);
		if (file?.endsWith("manifest.txt")) throw Error("mock transport timeout");
	};
	await drain(e, capture, now, 20);
	await drain(e, capture, now + 300000, 20);
	const row = await sql(e, "SELECT run_id,status FROM export_runs").first<{
		run_id: string;
		status: string;
	}>();
	assert.ok(row);
	assert.equal(row.status, "unknown");
	assert.deepEqual(sent, [
		"mindcache-" + row.run_id + "-1.json",
		"mindcache-" + row.run_id + "-1.csv",
		"mindcache-" + row.run_id + "-manifest.txt",
		"ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่",
	]);
	assert.equal(
		await sql(e, "SELECT count(payload) n FROM export_parts").first("n"),
		0,
	);
});

test("a pending retry keeps the same JSON payload and blocks the manifest during concurrent drains", async () => {
	const e = await fixture();
	await seed(e, 1);
	await job(e, "export:3", "export", { part: 1 }).run();
	const now = Date.now() + 10000;
	const json: string[] = [];
	const files: string[] = [];
	const capture: SendBot = async (text, _keys, _callback, file) => {
		assert.ok(file);
		files.push(file);
		if (file.endsWith(".json")) {
			json.push(text);
			if (json.length === 1) throw new Delivery("retry:300");
		}
	};
	await Promise.all([drain(e, capture, now, 15), drain(e, capture, now, 15)]);
	await drain(e, capture, now + 299999, 15);
	assert.equal(files.length, 2);
	assert.equal(
		await sql(e, "SELECT count(payload) n FROM export_parts").first("n"),
		1,
	);
	await Promise.all([
		drain(e, capture, now + 300000, 15),
		drain(e, capture, now + 300000, 15),
	]);
	assert.equal(files.length, 4);
	assert.equal(json.length, 2);
	assert.equal(json[0], json[1]);
	assert.ok(files[3].endsWith("manifest.txt"));
	assert.equal(
		await sql(e, "SELECT status FROM export_runs").first("status"),
		"complete",
	);
	assert.equal(
		await sql(e, "SELECT count(payload) n FROM export_parts").first("n"),
		0,
	);
});

test("changing the library during manifest delivery prevents completion", async () => {
	const e = await fixture();
	await seed(e, 1);
	await job(e, "export:4", "export", { part: 1 }).run();
	const messages: string[] = [];
	await drain(
		e,
		async (text, _keys, _callback, file) => {
			if (!file) messages.push(text);
			if (file?.endsWith("manifest.txt")) {
				await sql(
					e,
					"UPDATE bookmarks SET note=? WHERE owner_id=?",
					"เปลี่ยนระหว่างส่ง",
					"123",
				).run();
			}
		},
		Date.now() + 10000,
		20,
	);
	assert.deepEqual(messages, ["ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่"]);
	assert.equal(
		await sql(e, "SELECT status FROM export_runs").first("status"),
		"failed",
	);
	assert.equal(
		await sql(e, "SELECT count(payload) n FROM export_parts").first("n"),
		0,
	);
});

// A Worker stopped by the platform runs neither catch nor the final update.
async function claimAndStop(e: Env, now: number) {
	let queries = 0;
	const DB = new Proxy(e.DB, {
		get(target, key) {
			if (queries) throw Error("Worker stopped");
			if (key !== "prepare") return Reflect.get(target, key);
			return (statement: string) => {
				queries++;
				return target.prepare(statement);
			};
		},
	});
	await assert.rejects(
		drain({ ...e, DB }, async () => {}, now, 1),
		/Worker stopped/,
	);
}

test("a job whose Worker always stops fails after three attempts and frees the queue", async () => {
	const e = await fixture();
	await job(e, "stuck", "export_notice", {}, 1).run();
	await job(e, "next", "export_notice", {}, 2).run();
	let now = Date.now();
	for (let n = 0; n < 3; n++) {
		await claimAndStop(e, now);
		now += 300000;
	}
	const sent: string[] = [];
	const send: SendBot = async (text) => {
		sent.push(text);
	};
	await drain(e, send, now, 1);
	assert.equal(sent.length, 0);
	await drain(e, send, now, 1);
	assert.equal(sent.length, 1);
	assert.deepEqual(
		(await sql(e, "SELECT job_key,state FROM jobs ORDER BY due").all()).results,
		[
			{ job_key: "next", state: "done" },
			{ job_key: "stuck", state: "failed" },
		],
	);
});

test("jobs reclaimed for days before an upgrade are closed and free the queue", async () => {
	const e = await fixture();
	// The old queue reclaimed a stopped job every five minutes without a limit.
	for (const kind of ["metadata", "ai", "document", "export", "export_notice"])
		await job(e, "old:" + kind, kind, { id: 1, part: 1 }, 1).run();
	await sql(e, "UPDATE jobs SET attempts=1100,lease=1").run();
	await job(e, "next", "export_notice", {}, 2).run();
	const sent: string[] = [];
	await drain(
		e,
		async (text) => {
			sent.push(text);
		},
		Date.now() + 10000,
		20,
	);
	assert.deepEqual(
		(
			await sql(
				e,
				"SELECT state,count(*) n FROM jobs WHERE job_key LIKE 'old:%' GROUP BY state",
			).all()
		).results,
		[{ state: "failed", n: 5 }],
	);
	assert.equal(
		await sql(e, "SELECT state FROM jobs WHERE job_key='next'").first("state"),
		"done",
	);
	// One notice for the stopped document, one for the export, and the next job.
	assert.equal(sent.length, 3);
});

test("an export whose Worker always stops closes its run and notifies once", async () => {
	const e = await fixture();
	await seed(e, 11);
	await job(e, "export:6", "export", { part: 1 }, 1).run();
	let now = Date.now() + 10000;
	const sent: string[] = [];
	const send: SendBot = async (text, _keys, _callback, file) => {
		sent.push(file ? "file" : text);
	};
	await drain(e, send, now, 3);
	assert.deepEqual(sent, ["file", "file"]);
	for (let n = 0; n < 3; n++) {
		await claimAndStop(e, now);
		now += 300000;
	}
	await drain(e, send, now, 5);
	await drain(e, send, now + 300000, 5);
	assert.deepEqual(sent.slice(2), ["ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่"]);
	assert.equal(
		await sql(e, "SELECT status FROM export_runs").first("status"),
		"failed",
	);
	assert.equal(
		await sql(e, "SELECT count(payload) n FROM export_parts").first("n"),
		0,
	);
	assert.equal(
		await sql(e, "SELECT count(*) n FROM jobs WHERE state='pending'").first(
			"n",
		),
		0,
	);
});

test("a failed database call while closing a stopped export is retried", async () => {
	const e = await fixture();
	await seed(e, 1);
	await job(e, "export:12", "export", { part: 1 }, 1).run();
	await startExport(e, "export:12");
	await sql(e, "UPDATE jobs SET attempts=3,lease=1").run();
	let failures = 0;
	const DB = new Proxy(e.DB, {
		get(target, key) {
			if (key === "batch")
				return () => {
					failures++;
					throw Error("D1 unavailable");
				};
			const value = Reflect.get(target, key);
			return typeof value === "function" ? value.bind(target) : value;
		},
	});
	const sent: string[] = [];
	const send: SendBot = async (text) => {
		sent.push(text);
	};
	const now = Date.now() + 10000;
	await drain({ ...e, DB }, send, now, 1);
	assert.equal(failures, 1);
	await drain(e, send, now + 3600000, 5);
	await drain(e, send, now + 7200000, 5);
	assert.deepEqual(sent, ["ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่"]);
	assert.equal(
		await sql(e, "SELECT status FROM export_runs").first("status"),
		"failed",
	);

	// A permanent failure still has an end.
	await sql(
		e,
		"UPDATE jobs SET state='pending',attempts=3 WHERE kind='export'",
	).run();
	await sql(e, "UPDATE export_runs SET status='open'").run();
	for (let n = 3; n < 13; n++)
		await drain({ ...e, DB }, send, now + n * 3600000, 1);
	assert.equal(failures, 4);
	assert.equal(
		await sql(e, "SELECT state FROM jobs WHERE kind='export'").first("state"),
		"failed",
	);
});

test("only exported bookmark fields invalidate a run", async () => {
	const e = await fixture();
	await seed(e, 11);
	const revision = () =>
		sql(e, "SELECT rev FROM library_revision WHERE owner_id='123'").first<number>(
			"rev",
		);
	const before = await revision();
	for (const change of [
		"misses=1,link_status='ปกติ'",
		"expire_at=9",
		"public_title='เว็บ',description='คำอธิบาย'",
		"version=version+1,stamp=stamp||'x'",
		"title_locked=1-title_locked,folder_locked=1-folder_locked",
		"title=title",
	])
		await sql(e, `UPDATE bookmarks SET ${change} WHERE id=1`).run();
	assert.equal(await revision(), before);

	const other = await sql(
		e,
		"INSERT INTO folders(owner_id,name) VALUES('123','ปลายทาง') RETURNING id",
	).first<number>("id");
	for (const change of [
		"original_url='https://fixture.example/new'",
		"capture_source='ios_shortcut'",
		"original_content='ข้อความ'",
		"title='ใหม่'",
		"note='ใหม่'",
		"folder_id=" + other,
		"favorite=1-favorite",
		"is_read=1-is_read",
		"created_at=created_at+1",
		"deleted_at=iif(deleted_at IS NULL,5,NULL)",
		"summary=NULL",
	]) {
		const last = Number(await revision());
		await sql(e, `UPDATE bookmarks SET ${change} WHERE id=1`).run();
		assert.equal(await revision(), last + 1, change);
	}
	const [exported] = (await backup(e, 2)).items;
	assert.ok(exported.capture_source);
	assert.deepEqual(
		Object.keys(exported).sort(),
		[
			"capture_source",
			"created_at",
			"deleted_at",
			"favorite",
			"is_read",
			"note",
			"original_content",
			"original_url",
			"path",
			"summary",
			"tags",
			"title",
		],
		"a new backup field also needs the revision trigger",
	);
	const last = Number(await revision());
	await sql(e, "UPDATE bookmarks SET owner_id='456' WHERE id=1").run();
	assert.equal(await revision(), last + 1);
	assert.equal(
		await sql(
			e,
			"SELECT rev FROM library_revision WHERE owner_id='456'",
		).first("rev"),
		1,
	);
});

test("a link check during a bot export still delivers the complete backup", async () => {
	const e = await fixture();
	await seed(e, 11);
	await job(e, "export:8", "export", { part: 1 }).run();
	const now = Date.now() + 10000;
	const files: string[] = [];
	const send: SendBot = async (text, _keys, _callback, file) => {
		files.push(file ?? text);
	};
	await drain(e, send, now, 1);
	await sql(e, "UPDATE bookmarks SET misses=1,link_status='ไม่พบครั้งแรก'").run();
	await drain(e, send, now, 20);
	assert.equal(files.length, 5);
	assert.match(files[4], /manifest\.txt$/);
	assert.equal(
		await sql(e, "SELECT status FROM export_runs").first("status"),
		"complete",
	);
});

test("a Worker stopped after completing a run does not report a false failure", async () => {
	const e = await fixture();
	await seed(e, 1);
	await job(e, "export:9", "export", { part: 1 }).run();
	const now = Date.now() + 10000;
	const sent: string[] = [];
	const send: SendBot = async (text, _keys, _callback, file) => {
		sent.push(file ? "file" : text);
	};
	await drain(e, send, now, 20);
	await sql(
		e,
		"UPDATE jobs SET state='pending',attempts=3,lease=1 WHERE job_key LIKE '%.finalize'",
	).run();
	await drain(e, send, now + 300000, 5);
	assert.deepEqual(sent, ["file", "file", "file"]);
	assert.equal(
		await sql(e, "SELECT status FROM export_runs").first("status"),
		"complete",
	);
});

test("an export stopped before its first schedule still closes the run it opened", async () => {
	const e = await fixture();
	await seed(e, 1);
	await job(e, "export:11", "export", { part: 1 }, 1).run();
	await startExport(e, "export:11");
	await sql(e, "UPDATE jobs SET attempts=3,lease=1").run();
	const sent: string[] = [];
	await drain(
		e,
		async (text) => {
			sent.push(text);
		},
		Date.now() + 10000,
		5,
	);
	assert.deepEqual(sent, ["ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่"]);
	assert.equal(
		await sql(e, "SELECT status FROM export_runs").first("status"),
		"failed",
	);
});

test("upgrading from 0006 keeps rows, the revision and a run that is already open", async () => {
	const e = await fixture(6);
	await seed(e, 11);
	const first = await exportPage(e);
	const read = async () => [
		(await sql(e, "SELECT * FROM bookmarks ORDER BY id").all()).results,
		(await sql(e, "SELECT * FROM library_revision").all()).results,
		(await sql(e, "SELECT * FROM export_runs").all()).results,
	];
	const before = await read();
	await migrate(e.DB, migrations.slice(6));
	assert.deepEqual(await read(), before);
	await sql(e, "UPDATE bookmarks SET misses=1").run();
	const last = await exportPage(e, first.run, 2);
	assert.equal(last.manifest?.items, 11);
	assert.deepEqual(
		(await sql(e, "PRAGMA foreign_key_check").all()).results,
		[],
	);
});
