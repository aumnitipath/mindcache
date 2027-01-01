import type { Button } from "../../integrations/telegram/transport";
import { all, type Env, owner, sql } from "../../database/db";
import { positive, str, valid } from "../../../shared/validation";
import { edit } from "../bookmarks/writes";
import { ensureFolder } from "../folders/tree";
import { get } from "../bookmarks/queries";
import {
	button as btn,
	canLink,
	Delivery,
	type SendBot,
	telegram,
} from "../../integrations/telegram/transport";
import { permitted, publicFetch } from "../../fetch";
import { poll, partialFeed } from "./feeds";
export { feedItems, ingest } from "./feeds";
const day = 86400000,
	step = 300000;
export function clock(raw: string) {
	valid(/^\d{4}-\d\d-\d\d( \d\d:\d\d)?$/.test(raw));
	const local = raw.length === 10 ? raw + " 00:00" : raw;
	const time = Date.parse(local.replace(" ", "T") + ":00+07:00");
	valid(
		Number.isFinite(time) &&
			new Date(time + 7 * 3600000)
				.toISOString()
				.slice(0, 16)
				.replace("T", " ") === local,
	);
	return Math.ceil(time / step) * step;
}
const thai = (time: number) =>
	new Date(time).toLocaleString("th-TH", {
		timeZone: "Asia/Bangkok",
		dateStyle: "medium",
		timeStyle: "short",
	});
export function nextSunday(now: number) {
	const d = new Date(now);
	d.setUTCHours(12, 0, 0, 0);
	const next = +d + ((7 - d.getUTCDay()) % 7) * day;
	return next <= now ? next + 7 * day : next;
}
type State = {
	automation: number;
	digest_due: number | null;
	last_success: number;
	check_cursor: number;
};
async function state(e: Env) {
	await sql(
		e,
		"INSERT OR IGNORE INTO settings(owner_id) VALUES(?)",
		owner(e),
	).run();
	const result = await sql(
		e,
		"SELECT * FROM settings WHERE owner_id=?",
		owner(e),
	).first<State>();
	valid(result);
	return result;
}
async function remind(
	e: Env,
	id: number,
	due: number,
	send: SendBot,
	now: number,
) {
	valid(due > now && !(await get(e, id)).deleted_at);
	await sql(
		e,
		"INSERT OR IGNORE INTO reminders(owner_id,bookmark_id,due) VALUES(?,?,?)",
		owner(e),
		id,
		due,
	).run();
	return send("เตือน #" + id + " " + thai(due) + " น. (รอบ 5 นาที)");
}
export async function reminderButton(
	e: Env,
	action: string,
	id: number,
	version: number,
	send: SendBot,
	now = Date.now(),
) {
	if (action === "cancelrem" || action === "snooze") {
		const res = await sql(
			e,
			action === "cancelrem"
				? "DELETE FROM reminders WHERE owner_id=? AND id=? AND version=?"
				: "UPDATE reminders SET due=due+86400000,version=version+1 WHERE owner_id=? AND id=? AND version=?",
			owner(e),
			id,
			version,
		).run();
		valid(res.meta.changes);
		return send(action === "snooze" ? "เลื่อน 1 วัน" : "ยกเลิกแล้ว");
	}
	const b = await get(e, id);
	valid(b.version === version);
	const key = ":" + id + ":" + version;
	if (action === "remind")
		return send("ตั้งเวลาเตือน", [
			[btn("พรุ่งนี้", "day" + key), btn("อีก 7 วัน", "week" + key)],
		]);
	if (action === "purge" || action === "destroy") {
		valid(b.deleted_at);
		if (action === "purge")
			return send("ยืนยันลบถาวร? กู้คืนไม่ได้", [[btn("ลบถาวร", "destroy" + key)]]);
		valid(
			(
				await sql(
					e,
					"DELETE FROM bookmarks WHERE owner_id=? AND id=? AND version=? AND deleted_at IS NOT NULL",
					owner(e),
					id,
					version,
				).run()
			).meta.changes,
		);
		return send("ลบถาวรแล้ว");
	}
	valid(action === "day" || action === "week");
	return remind(
		e,
		id,
		Math.ceil(now / step) * step + (action === "week" ? 7 : 1) * day,
		send,
		now,
	);
}
export function linkStatus(status: number, misses: number) {
	if (status === 404 || status === 410)
		return {
			misses: misses + 1,
			label: misses ? "ตรวจเอง · ไม่พบซ้ำ" : "ไม่พบครั้งแรก",
		};
	return {
		misses: 0,
		label:
			status === 403
				? "เว็บปิดกั้น"
				: status === 429
					? "จำกัดคำขอ"
					: status === 0
						? "หมดเวลา"
						: status >= 200 && status < 300
							? "ปกติ"
							: "ตรวจเอง · " + status,
	};
}
async function check(e: Env, s: State, send: SendBot) {
	const rows = await all<{ id: number; original_url: string; misses: number }>(
		e,
		"SELECT id,original_url,misses FROM bookmarks WHERE owner_id=? AND original_url<>'' AND deleted_at IS NULL AND id>? ORDER BY id LIMIT 3",
		owner(e),
		s.check_cursor,
	);
	const lines: string[] = [];
	for (const r of rows) {
		let status = 0;
		try {
			status = (
				await publicFetch(
					r.original_url,
					e.LOCAL_ONLY ? "" : e.FETCH_ALLOWLIST,
					{},
					fetch,
					4000,
					"check",
				)
			).status;
		} catch (err) {
			if (!(err instanceof Error && err.message === "timeout")) {
				lines.push("#" + r.id + " ข้าม · ตรวจปลายทางไม่ได้");
				continue;
			}
		}
		const result = linkStatus(status, r.misses);
		await sql(
			e,
			"UPDATE bookmarks SET misses=?,link_status=? WHERE id=? AND owner_id=?",
			result.misses,
			result.label,
			r.id,
			owner(e),
		).run();
		lines.push("#" + r.id + " " + result.label);
	}
	await sql(
		e,
		"UPDATE settings SET check_cursor=? WHERE owner_id=?",
		rows.length === 3 ? rows[2].id : 0,
		owner(e),
	).run();
	return send(lines.join("\n") || "ครบชุดแล้ว เริ่มใหม่ด้วย /check");
}
export async function automation(
	e: Env,
	command: string,
	arg: string,
	send: SendBot,
	now = Date.now(),
) {
	const o = owner(e),
		s = await state(e),
		[key, value, ...rest] = arg.split(" "),
		id = Number(key);
	switch (command) {
		case "/automation": {
			if (["on", "off"].includes(arg))
				await sql(
					e,
					"UPDATE settings SET automation=? WHERE owner_id=?",
					Number(arg === "on"),
					o,
				).run();
			const current = await state(e);
			const latest = await sql(
				e,
				"SELECT status FROM delivery_log WHERE owner_id=? ORDER BY updated DESC LIMIT 1",
				o,
			).first<string>("status");
			const job = await sql(
				e,
				"SELECT kind,state FROM jobs WHERE owner_id=? ORDER BY rowid DESC LIMIT 1",
				o,
			).first();
			return send(
				"อัตโนมัติ " +
					(current.automation ? "เปิด" : "ปิด") +
					" · Cron " +
					(current.last_success ? thai(current.last_success) : "รอรอบแรก") +
					" · ส่ง " +
					(latest ?? "-") +
					" · " +
					(job?.kind ?? "") +
					" " +
					(job?.state ?? ""),
			);
		}
		case "/remind":
			valid(rest.length === 1);
			return remind(e, id, clock(value + " " + rest[0]), send, now);
		case "/reminders": {
			const rows = await all<{
				id: number;
				bookmark_id: number;
				due: number;
				version: number;
			}>(
				e,
				"SELECT * FROM reminders WHERE owner_id=? ORDER BY due LIMIT 10 OFFSET ?",
				o,
				(positive(id || 1) - 1) * 10,
			);
			return send(
				rows.map((r) => "#" + r.bookmark_id + " " + thai(r.due)).join("\n") ||
					"ยังไม่มีเตือน",
				rows.length
					? rows.map((r) => [
							btn(
								"เลื่อน #" + r.bookmark_id + " 1 วัน",
								"snooze:" + r.id + ":" + r.version,
							),
							btn("ยกเลิก", "cancelrem:" + r.id + ":" + r.version),
						])
					: undefined,
			);
		}
		case "/expire":
		case "/restore": {
			const row = await get(e, id);
			if (command === "/restore") {
				valid(row.deleted_at);
				await edit(e, row, { deleted_at: null });
				return send("กู้คืนแล้ว");
			}
			const due = clock(value);
			valid(due > now && !row.deleted_at);
			await sql(
				e,
				"UPDATE bookmarks SET expire_at=? WHERE id=? AND owner_id=?",
				due,
				id,
				o,
			).run();
			return send("ย้ายลงถังขยะ " + thai(due));
		}
		case "/digest":
			valid(["on", "off"].includes(arg));
			await sql(
				e,
				"UPDATE settings SET digest_due=? WHERE owner_id=?",
				arg === "on" ? nextSunday(now) : null,
				o,
			).run();
			return send("สรุปวันอาทิตย์ 19.00 น. " + arg);
		case "/check":
			return check(e, s, send);
		case "/rss": {
			if (key === "list") {
				const rows = await all<{
					id: number;
					url: string;
					name: string;
					seeded: number;
				}>(
					e,
					"SELECT f.id,f.url,d.name,f.seeded FROM feeds f JOIN folders d ON d.id=f.folder_id AND d.owner_id=f.owner_id WHERE f.owner_id=? LIMIT 10 OFFSET ?",
					o,
					(positive(Number(value) || 1) - 1) * 10,
				);
				return send(
					rows.length
						? rows
								.map(
									(x) =>
										x.id +
										" " +
										new URL(x.url).hostname +
										" · " +
										x.name +
										(x.seeded === partialFeed ? " · อ่านได้บางส่วน" : ""),
								)
								.join("\n") + "\nตรวจไม่เกิน 20 ลิงก์แรกต่อฟีด อาจพลาดรายการเก่ากว่านั้น"
						: "ไม่มีฟีด",
				);
			}
			if (key === "remove") {
				await sql(
					e,
					"DELETE FROM feeds WHERE id=? AND owner_id=?",
					positive(Number(value)),
					o,
				).run();
				return send("นำฟีดออกแล้ว");
			}
			valid(key === "add");
			permitted(value, e.FETCH_ALLOWLIST);
			const folder = await ensureFolder(e, [
				str(rest.join(" "), 80) || "Inbox",
			]);
			await sql(
				e,
				"INSERT INTO feeds(owner_id,url,folder_id,due) VALUES(?,?,?,?) ON CONFLICT(owner_id,url) DO UPDATE SET folder_id=excluded.folder_id",
				o,
				value,
				folder,
				now,
			).run();
			return send("ติดตามแล้ว รอบแรกเก็บจุดเริ่มต้น");
		}
	}
}
async function digest(e: Env, due: number) {
	const o = owner(e),
		start = due - 7 * day;
	const groups = await all<{ name: string; n: number }>(
		e,
		"SELECT name,count(*) n FROM bookmarks b JOIN folders f ON b.folder_id=f.id WHERE b.owner_id=? AND b.deleted_at IS NULL AND created_at>=? AND created_at<? GROUP BY f.id ORDER BY n DESC",
		o,
		start,
		due,
	);
	const old = await all<{
		id: number;
		title: string;
		original_url: string;
		version: number;
	}>(
		e,
		"SELECT id,title,original_url,version FROM bookmarks WHERE owner_id=? AND deleted_at IS NULL AND is_read=0 AND created_at<? ORDER BY created_at LIMIT 5",
		o,
		start,
	);
	return {
		text:
			"สัปดาห์นี้บันทึก " +
			groups.reduce((sum, r) => sum + r.n, 0) +
			" รายการ · " +
			groups
				.slice(0, 3)
				.map((g) => g.name + " " + g.n)
				.join(", ") +
			"\nค้างอ่านเกิน 7 วัน " +
			old.length +
			" รายการแรก",
		keys: old.map((b) => [
			{
				text: b.title.slice(0, 50),
				...(b.original_url && canLink(b.original_url)
					? { url: b.original_url }
					: { callback_data: "show:" + b.id + ":" + b.version }),
			},
		]),
	};
}
type Notice = { text: string; keys?: Button[][] };
async function occurrence(
	e: Env,
	key: string,
	now: number,
	send: SendBot,
	make: () => Promise<Notice | null>,
	finish: D1PreparedStatement,
) {
	const o = owner(e),
		k = o + ":" + key;
	if (
		!(await sql(
			e,
			"SELECT 1 FROM settings WHERE owner_id=? AND automation=1",
			o,
		).first())
	)
		return;
	const lock = await sql(
		e,
		`INSERT INTO delivery_log(occurrence,owner_id,status,updated,lease,attempts) VALUES(?,?,'working',?,?,1)
ON CONFLICT(occurrence) DO UPDATE SET status='working',lease=excluded.lease,attempts=attempts+1,updated=excluded.updated
WHERE status IN ('working','retry') AND lease<=? AND attempts<3 RETURNING attempts,notice`,
		k,
		o,
		now,
		now + 120000,
		now,
	).first<{ attempts: number; notice: string }>();
	if (!lock) {
		const expired = await sql(
			e,
			"SELECT 1 FROM delivery_log WHERE occurrence=? AND lease<=? AND (status='sending' OR (status='working' AND attempts>=3))",
			k,
			now,
		).first();
		if (expired)
			await e.DB.batch([
				sql(
					e,
					"UPDATE delivery_log SET status='unknown',updated=?,notice=NULL WHERE occurrence=?",
					now,
					k,
				),
				finish,
			]);
		return;
	}
	let status = "sent",
		delay = 60000 * 2 ** lock.attempts;
	try {
		const notice: Notice | null = lock.notice
			? JSON.parse(lock.notice)
			: await make();
		if (notice) {
			const [kind, first, second] = key.split(":");
			const claim = await sql(
				e,
				`UPDATE delivery_log SET status='sending',notice=? WHERE occurrence=? AND attempts=? AND status='working' AND EXISTS(SELECT 1 FROM settings WHERE owner_id=? AND automation=1)
 AND (EXISTS(SELECT 1 FROM reminders WHERE owner_id=? AND id=? AND version=? AND ?='remind')
 OR EXISTS(SELECT 1 FROM feeds WHERE owner_id=? AND id=? AND due=? AND ?='rss')
 OR EXISTS(SELECT 1 FROM settings WHERE owner_id=? AND digest_due=? AND ?='digest'))`,
				key.startsWith("rss:") ? JSON.stringify(notice) : null,
				k,
				lock.attempts,
				o,
				o,
				first,
				second ?? null,
				kind,
				o,
				first,
				second ?? null,
				kind,
				o,
				first,
				kind,
			).run();
			if (!claim.meta.changes) return;
			await send(notice.text, notice.keys);
		}
	} catch (err) {
		status = "retry";
		if (err instanceof Delivery) {
			if (err.message.startsWith("retry:"))
				delay = Math.max(delay, Number(err.message.split(":")[1]) * 1000);
			else status = err.message === "unknown" ? "unknown" : "failed";
		}
		if (status === "retry" && lock.attempts >= 3) status = "failed";
	}
	const update = sql(
		e,
		"UPDATE delivery_log SET status=?,lease=?,updated=? WHERE occurrence=? AND attempts=?",
		status,
		now + delay,
		now,
		k,
		lock.attempts,
	);
	await e.DB.batch(status === "retry" ? [update] : [update, finish]);
}
export async function cron(e: Env, send = telegram(e), now = Date.now()) {
	const o = owner(e),
		s = await state(e);
	if (!s.automation) return;
	await sql(
		e,
		`UPDATE bookmarks SET deleted_at=?,expire_at=NULL,version=version+1
			WHERE id IN (SELECT id FROM bookmarks WHERE owner_id=? AND expire_at<=? ORDER BY expire_at LIMIT 20)
			AND EXISTS (SELECT 1 FROM settings WHERE owner_id=? AND automation=1)`,
		now,
		o,
		now,
		o,
	).run();
	const rows = await all<{
		id: number;
		version: number;
		bookmark_id: number;
		due: number;
	}>(
		e,
		`SELECT t.* FROM reminders t LEFT JOIN delivery_log d ON d.occurrence=t.owner_id||':remind:'||t.id||':'||t.version
 WHERE t.owner_id=? AND t.due<=? AND (d.lease IS NULL OR d.lease<=?) ORDER BY t.due LIMIT 3`,
		o,
		now,
		now,
	);
	for (const r of rows)
		await occurrence(
			e,
			"remind:" + r.id + ":" + r.version,
			now,
			send,
			async () => {
				const b = await get(e, r.bookmark_id);
				if (
					b.deleted_at ||
					!(await sql(
						e,
						"SELECT 1 FROM reminders WHERE id=? AND version=?",
						r.id,
						r.version,
					).first())
				)
					return null;
				return {
					text:
						"ถึงเวลา " + thai(r.due) + " · " + b.title + "\n" + b.original_url,
					keys: [[btn("อีก 1 วัน", "day:" + b.id + ":" + b.version)]],
				};
			},
			sql(e, "DELETE FROM reminders WHERE id=? AND version=?", r.id, r.version),
		);
	if (s.digest_due && s.digest_due <= now) {
		const due = s.digest_due;
		await occurrence(
			e,
			"digest:" + due,
			now,
			send,
			() => digest(e, due),
			sql(
				e,
				"UPDATE settings SET digest_due=? WHERE owner_id=? AND digest_due=?",
				nextSunday(now),
				o,
				due,
			),
		);
	}
	const f = await sql(
		e,
		`SELECT t.* FROM feeds t LEFT JOIN delivery_log d ON d.occurrence=t.owner_id||':rss:'||t.id||':'||t.due
 WHERE t.owner_id=? AND t.due<=? AND (d.lease IS NULL OR d.lease<=?) ORDER BY t.due LIMIT 1`,
		o,
		now,
		now,
	).first<{ id: number; due: number }>();
	if (f)
		await occurrence(
			e,
			"rss:" + f.id + ":" + f.due,
			now,
			send,
			async () => {
				const { count, partial, changed } = await poll(e, f.id, f.due);
				if (partial && changed)
					return {
						text: `RSS อ่านได้บางส่วน ตรวจเฉพาะ 20 ลิงก์แรก อาจมีรายการตกหล่น · เพิ่ม ${count} รายการ ดู /rss list`,
					};
				return count ? { text: "RSS เพิ่ม " + count + " รายการ ดู /list" } : null;
			},
			sql(
				e,
				"UPDATE feeds SET due=? WHERE id=? AND due=? AND owner_id=?",
				now + 3600000,
				f.id,
				f.due,
				o,
			),
		);
	await sql(
		e,
		"UPDATE settings SET last_success=? WHERE owner_id=?",
		now,
		o,
	).run();
}
