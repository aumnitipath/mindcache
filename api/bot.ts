import { automation, reminderButton } from "./automation";
import { accept, aiCommand, queueAI } from "./ai";
import {
	edit,
	ensureFolder,
	folders,
	get,
	list,
	save,
	stats,
	tags,
	type Filter,
} from "./bookmarks";
import type { Row } from "../shared/bookmarks";
import { type Env, job, owner, settings, sql } from "./db";
import { Invalid, str, valid } from "../shared/validation";
import { parse, type Message } from "./url";
import { manageShortcut } from "./shortcut";
import { button as btn, Delivery, type SendBot } from "./telegram";
type Update = {
	update_id: number;
	message?: Message;
	callback_query?: {
		id: string;
		data: string;
		from: { id: number };
		message?: Message;
	};
};
const help =
	"ส่งลิงก์ http/https ได้ครั้งละ 5 รายการ พร้อมโน้ตและ #แท็ก ระวังลิงก์ส่วนตัวและ URL ที่มีรหัสลับ\n/list /search คำ /folder /tags /fav /unread /random /stats /export /cancel\n/app /remind id YYYY-MM-DD HH:mm /reminders /digest on|off /rss add URL หมวด /rss list /rss remove id /check /expire id YYYY-MM-DD /trash /restore id /automation on|off|status\n/ai status | on | off | auto on | auto off\nAI จะส่งเฉพาะชื่อและคำอธิบายสาธารณะให้ผู้ให้บริการภายนอกเมื่อเปิด คำขอที่ส่งแล้วอาจมีค่าใช้จ่าย";
export function card(send: SendBot, r: Row, prefix = "") {
	const b = (t: string, a: string) => btn(t, [a, r.id, r.version].join(":"));
	return send(
		prefix +
			" #" +
			r.id +
			" · " +
			r.title +
			"\n" +
			(r.original_url || "ข้อความ") +
			"\n" +
			r.folder +
			" " +
			r.tags.map((t) => "#" + t).join(" ") +
			"\n" +
			(r.note || (!r.original_url && r.original_content) || "").slice(0, 900) +
			(r.link_status ? "\nตรวจลิงก์ · " + r.link_status : "") +
			(r.summary ? "\nจากข้อมูลหน้าเว็บ · " + r.summary : ""),
		r.deleted_at
			? [[b("กู้คืน", "undo"), b("ลบถาวร", "purge")]]
			: [
					[
						b(r.is_read ? "ยังไม่อ่าน" : "อ่านแล้ว", "read"),
						b(r.favorite ? "เลิกโปรด" : "โปรด", "fav"),
						b("หมวด", "folder"),
					],
					[b("แท็ก", "tags"), b("โน้ต", "note"), b("ชื่อ", "title")],
					[b("เตือน", "remind"), b("แนะนำด้วย AI", "ai"), b("ลบ", "delete")],
				],
	);
}
async function conversation(e: Env, data: unknown) {
	await sql(
		e,
		"INSERT INTO settings(owner_id,conversation,ttl) VALUES(?,?,?) ON CONFLICT(owner_id) DO UPDATE SET conversation=excluded.conversation,ttl=excluded.ttl",
		owner(e),
		JSON.stringify(data),
		Date.now() + 600000,
	).run();
}
async function page(e: Env, send: SendBot, f: Filter) {
	const rows = await list(e, f);
	if (!rows.length) return send("ไม่พบรายการ");
	const keys = rows.map((r) => [
		btn(
			"#" + r.id + " " + r.title.slice(0, 45),
			"show:" + r.id + ":" + r.version,
		),
	]);
	if (rows.length === 10) {
		const ref = crypto.randomUUID().slice(0, 10);
		await conversation(e, { ref, filter: { ...f, page: (f.page ?? 1) + 1 } });
		keys.push([btn("ถัดไป", "next:" + ref)]);
	}
	return send("บุ๊กมาร์ก · หน้า " + (f.page ?? 1), keys);
}
async function callback(
	e: Env,
	send: SendBot,
	q: NonNullable<Update["callback_query"]>,
	update: number,
) {
	await send("", undefined, q.id).catch(() => {});
	const [action, key, v] = String(q.data).split(":");
	if (action === "enable") {
		const state = await settings(e);
		valid(state && state.ttl > Date.now());
		const consent = JSON.parse(state.conversation);
		valid(
			consent?.ref === key &&
				consent.provider === e.AI_PROVIDER &&
				state.epoch === consent.epoch,
		);
		await conversation(e, null);
		return send(await aiCommand(e, "on", Date.now(), consent.epoch));
	}
	if (action === "next") {
		const state = await settings(e);
		valid(state && state.ttl > Date.now());
		const data = JSON.parse(state.conversation);
		valid(data?.ref === key);
		return page(e, send, data.filter);
	}
	if (
		[
			"snooze",
			"cancelrem",
			"day",
			"week",
			"remind",
			"purge",
			"destroy",
		].includes(action)
	)
		return reminderButton(e, action, Number(key), Number(v), send);
	const id = Number(key),
		version = Number(v),
		r = await get(e, id);
	if (r.version !== version) return card(send, r, "ข้อมูลเปลี่ยนแล้ว กรุณาเลือกใหม่");
	if (action === "show") return card(send, r);
	if (action === "undo" && r.deleted_at)
		return card(send, await edit(e, r, { deleted_at: null }));
	valid(!r.deleted_at);
	if (["folder", "tags", "note", "title"].includes(action)) {
		await conversation(e, { action, id, version });
		return send(
			"พิมพ์" +
				(
					{
						folder: "ชื่อหมวด ใช้ / คั่นหมวดย่อย",
						tags: "แท็กคั่นด้วยช่องว่าง",
						note: "โน้ต",
						title: "ชื่อใหม่",
					} as Record<string, string>
				)[action] +
				" ภายใน 10 นาที หรือ /cancel\n" +
				(action === "note"
					? "พิมพ์ข้อความก่อนลิงก์เพื่อใส่ในโน้ต ถ้าขึ้นต้นด้วยลิงก์จะบันทึกเป็นบุ๊กมาร์ก"
					: "ถ้าข้อความมีลิงก์ จะบันทึกเป็นบุ๊กมาร์กแทน"),
		);
	}
	if (action === "delete")
		return send("ย้ายลงถังขยะ?", [
			[
				btn("ยืนยัน", "confirm:" + id + ":" + version),
				btn("ยกเลิก", "show:" + id + ":" + version),
			],
		]);
	if (action === "ai") {
		const status = await aiCommand(e, "status");
		if (!status.includes("enabled=true")) return send(status);
		await queueAI(e, "ai:" + update, id, false);
		return send("รอตรวจข้อมูลหน้าเว็บ");
	}
	if (action === "accept") return card(send, await accept(e, id, version));
	if (action === "reject") {
		await sql(
			e,
			"DELETE FROM suggestions WHERE bookmark_id=? AND version=?",
			id,
			version,
		).run();
		return send("ทิ้งคำแนะนำแล้ว");
	}
	valid(["confirm", "fav", "read"].includes(action));
	return card(
		send,
		await edit(
			e,
			r,
			action === "confirm"
				? { deleted_at: Date.now() }
				: action === "fav"
					? { favorite: 1 - r.favorite }
					: { is_read: 1 - r.is_read },
		),
	);
}
async function handle(
	e: Env,
	u: Update,
	m: Message,
	send: SendBot,
	lease: string,
) {
	if (u.callback_query) return callback(e, send, u.callback_query, u.update_id);
	const text = (m.text ?? "").trim(),
		[command, ...args] = text.split(/\s+/),
		arg = args.join(" ");
	switch (command.split("@")[0]) {
		case "/shortcut":
		case "/shortcut_token":
		case "/shortcut_revoke":
			return send(
				await manageShortcut(e, command.split("@")[0], u.update_id, lease),
			);
		case "/app":
			valid(/^https:\/\/[a-z0-9.-]+$/i.test(e.PUBLIC_BASE_URL));
			return send("เปิดคลังของคุณ", [
				[{ text: "MindCache", web_app: { url: e.PUBLIC_BASE_URL + "/app/" } }],
			]);
		case "/help":
		case "/start":
			return send(help + "\n/shortcut บันทึกจากแผ่นแชร์บน iPhone");
		case "/cancel":
			await conversation(e, null);
			return send("ยกเลิกแล้ว");
		case "/ai":
			if (arg === "on") {
				const status = await aiCommand(e, "status");
				const state = await settings(e);
				valid(state);
				const ref = crypto.randomUUID().slice(0, 12);
				await conversation(e, {
					ref,
					provider: e.AI_PROVIDER,
					epoch: state.epoch,
				});
				return send(status, [[btn("ยืนยันเปิด AI", "enable:" + ref)]]);
			}
			return send(await aiCommand(e, arg));
		case "/stats": {
			const s = await stats(e);
			return send(
				"ทั้งหมด " +
					s?.total +
					" · โปรด " +
					s?.favorites +
					" · ยังไม่อ่าน " +
					s?.unread,
			);
		}
		case "/folder":
		case "/tags": {
			const groups = command === "/folder" ? await folders(e) : await tags(e);
			const n = Number(arg) || 1;
			valid(Number.isInteger(n) && n > 0);
			return send(
				groups
					.slice((n - 1) * 10, n * 10)
					.map((x) => x.name)
					.join("\n") +
					(groups.length > n * 10 ? "\n" + command + " " + (n + 1) : "") ||
					"ยังไม่มีรายการ",
			);
		}
		case "/export":
			await job(e, "export:" + u.update_id, "export", { part: 1 }).run();
			return send("กำลังจัดไฟล์ JSON และ CSV");
		case "/remind":
		case "/reminders":
		case "/digest":
		case "/rss":
		case "/expire":
		case "/restore":
		case "/check":
		case "/automation":
			return automation(e, command.split("@")[0], arg, send);
		case "/trash":
		case "/search":
		case "/list":
		case "/fav":
		case "/unread":
		case "/random":
			return page(e, send, {
				q: command === "/search" ? arg : "",
				view: command.slice(1),
			});
	}
	const state = await settings(e);
	const pending =
		state?.conversation && state.ttl > Date.now()
			? JSON.parse(state.conversation)
			: null;
	const p = parse(m);
	// Keep prose with a reference as a note, but treat a leading link as a save.
	const noteReply = pending?.action === "note" && text && !p.startsWithLink;
	if (p.rejected && (!p.urls.length || noteReply))
		return send(
			"พบลิงก์ที่ใช้ไม่ได้ กรุณาส่งใหม่ด้วย URL แบบ http หรือ https ไม่เกิน 2,048 ตัวอักษร โดยไม่มีชื่อผู้ใช้หรือรหัสผ่านใน URL",
		);
	if (
		state &&
		pending?.action &&
		text &&
		!text.startsWith("/") &&
		(!p.urls.length || noteReply)
	) {
		const action = pending.action;
		const patch =
			action === "folder"
				? {
						folder_id: await ensureFolder(
							e,
							text.split("/").map((n) => {
								const name = str(n, 80);
								valid(name);
								return name;
							}),
						),
					}
				: action === "tags"
					? { tags: text.replaceAll("#", "").split(/\s+/) }
					: { [action]: action === "note" ? p.noteText : text };
		const row = await edit(e, pending, patch, "manual", {
			conversation: state.conversation,
			ttl: state.ttl,
			updateId: u.update_id,
			lease,
		});
		return card(send, row);
	}
	if (!p.urls.length) return send(help);
	const saved = await save(
		e,
		u.update_id,
		p,
		lease,
		state && pending?.action ? state : undefined,
	);
	for (const { row, added } of saved)
		await card(send, row, added ? "เพิ่มแล้ว" : "มีอยู่แล้ว");
	if (saved.length && p.skipped)
		await send("ข้าม " + p.skipped + " ลิงก์ เกิน 5 รายการ");
	if (saved.length && p.rejected)
		await send("ข้าม " + p.rejected + " ลิงก์ที่รูปแบบไม่ถูกต้อง");
}
export async function webhook(e: Env, u: Update, send: SendBot) {
	const q = u?.callback_query,
		m = q ? q.message : u?.message;
	if (
		m?.chat?.type !== "private" ||
		String(m.chat.id) !== owner(e) ||
		String((q ?? m).from?.id) !== owner(e) ||
		!Number.isSafeInteger(u.update_id)
	)
		return;
	// A retry must not reinterpret a conversation response as a new link.
	const lease = "processing:" + crypto.randomUUID();
	const claim = await sql(
		e,
		`INSERT INTO processed_updates VALUES(?,?,?) ON CONFLICT(update_id)
DO UPDATE SET nonce=excluded.nonce,created_at=excluded.created_at
WHERE processed_updates.nonce LIKE 'processing:%' AND processed_updates.created_at<?`,
		u.update_id,
		lease,
		Date.now(),
		Date.now() - 120000,
	).run();
	if (!claim.meta.changes) {
		if (q) await send("", undefined, q.id).catch(() => {});
		const active = await sql(
			e,
			"SELECT 1 FROM processed_updates WHERE update_id=? AND nonce LIKE 'processing:%'",
			u.update_id,
		).first();
		if (active) throw Error("busy");
		return;
	}
	try {
		await handle(e, u, m, send, lease);
	} catch (err) {
		if (err instanceof Invalid) await send(err.message).catch(() => {});
		else if (!(err instanceof Delivery)) {
			await sql(
				e,
				"DELETE FROM processed_updates WHERE update_id=? AND nonce=?",
				u.update_id,
				lease,
			).run();
			throw err;
		}
	}
	// Bookmark saves and edit replies already finalized their nonce in the batch.
	await sql(
		e,
		"UPDATE processed_updates SET nonce='done' WHERE update_id=? AND nonce=?",
		u.update_id,
		lease,
	).run();
	return true;
}
