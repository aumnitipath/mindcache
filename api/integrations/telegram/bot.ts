import {
	automation,
	reminderButton,
} from "../../modules/automation/automation";
import {
	accept,
	aiCommand,
	aiState,
	queueAI,
	reject,
} from "../../modules/ai/ai";
import { edit, save } from "../../modules/bookmarks/writes";
import {
	ensureFolder,
	folders,
	quickFolder,
	recentFolders,
} from "../../modules/folders/tree";
import {
	get,
	listPage,
	stats,
	tags,
	type Filter,
} from "../../modules/bookmarks/queries";
import { card, displayText } from "./card";
import { beginEdit, cancelContexts, readContext, remember } from "./contexts";
import type { Row } from "../../../shared/bookmarks";
import { type Env, job, owner, settings, sql } from "../../database/db";
import { Invalid, positive, str, valid } from "../../../shared/validation";
import { parse, type Message } from "../../url";
import { describeAll, trackCard } from "../../jobs/metadata";
import { manageShortcut } from "../../modules/shortcut/save";
import {
	button as btn,
	Delivery,
	isCallbackData,
	type SendBot,
	truncate,
} from "./transport";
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
	"ส่งลิงก์ http/https ได้ครั้งละ 5 รายการ พร้อมโน้ตและ #แท็ก ถ้าแท็กตรงกับชื่อหมวดจะเข้าหมวดนั้นเลย ระวังลิงก์ส่วนตัวและ URL ที่มีรหัสลับ\n/list /search คำ /folder /tags /fav /unread /random /stats /export /cancel\n/app /remind id YYYY-MM-DD HH:mm /reminders /digest on|off /rss add URL หมวด /rss list /rss remove id /check /describe /expire id YYYY-MM-DD /trash /restore id /automation on|off|status\n/ai status | on | off | auto on | auto off\nAI จะส่งเฉพาะชื่อและคำอธิบายสาธารณะให้ผู้ให้บริการภายนอกเมื่อเปิด คำขอที่ส่งแล้วอาจมีค่าใช้จ่าย";
// An unsorted bookmark offers folders on its card. The buttons are optional, so a
// failed lookup must not hide the card that confirms a save.
export async function show(
	e: Env,
	send: SendBot,
	r: Row,
	prefix?: string,
	options?: Parameters<typeof card>[3],
) {
	const choices =
		r.folder === "Inbox" && !r.deleted_at && options?.menu !== "more"
			? await recentFolders(e, r.folder_id).catch(() => [])
			: undefined;
	return card(send, r, prefix, { ...options, folders: choices });
}
async function page(e: Env, send: SendBot, f: Filter, number = 1) {
	// Only a legacy menu carries an offset; all new menus use a cursor.
	const { items: rows, nextCursor } = await listPage(e, f);
	if (!rows.length) return send("ไม่พบรายการ");
	const keys = rows.map((r) => [
		btn(
			"#" + r.id + " " + truncate(displayText(r.title), 45),
			"show:" + r.id + ":" + r.version,
		),
	]);
	if (nextCursor) {
		const ref = await remember(e, "page", {
			filter: { ...f, page: undefined, cursor: nextCursor },
			page: number + 1,
		});
		keys.push([btn("ถัดไป", "next:" + ref)]);
	}
	return send("บุ๊กมาร์ก · หน้า " + number, keys);
}
async function callback(
	e: Env,
	send: SendBot,
	q: NonNullable<Update["callback_query"]>,
	update: number,
) {
	await send("", undefined, q.id).catch(() => {});
	valid(isCallbackData(q.data));
	const [action, key, v, destination, ...extra] = q.data.split(":");
	valid(
		!extra.length &&
			(destination !== undefined) === ["move", "quick"].includes(action),
	);
	if (action === "enable") {
		valid(key && v === undefined);
		const consent = await readContext(e, "consent", key);
		const state = await settings(e);
		valid(consent.provider === e.AI_PROVIDER && state?.epoch === consent.epoch);
		return send(await aiCommand(e, "on", Date.now(), consent.epoch));
	}
	if (action === "next") {
		valid(key && v === undefined);
		const data = await readContext(e, "page", key);
		return page(e, send, data.filter, data.page ?? data.filter.page);
	}
	if (action === "accept" || action === "reject") {
		valid(key && v === undefined);
		if (action === "accept") return show(e, send, await accept(e, key));
		await reject(e, key);
		return send("ทิ้งคำแนะนำแล้ว");
	}
	const id = positive(Number(key)),
		version = positive(Number(v));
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
		return reminderButton(e, action, id, version, send);
	const r = await get(e, id);
	const target = q.message?.message_id;
	const messageId =
		target && Number.isSafeInteger(target) && target > 0 ? target : undefined;
	if (r.version !== version)
		return show(e, send, r, "ข้อมูลเปลี่ยนแล้ว กรุณาเลือกใหม่", {
			messageId: action === "show" ? undefined : messageId,
		});
	if (action === "show") return show(e, send, r);
	if (action === "undo" && r.deleted_at)
		return show(e, send, await edit(e, r, { deleted_at: null }), "กู้คืนแล้ว", {
			messageId,
		});
	valid(!r.deleted_at);
	if (action === "more" || action === "back")
		return show(e, send, r, "", {
			messageId,
			menu: action,
			showAI:
				action === "more" && Boolean(r.original_url) && (await aiState(e)).enabled,
		});
	if (action === "move" || action === "quick") {
		const choice = positive(Number(destination));
		return show(
			e,
			send,
			await edit(e, r, {
				folder_id: action === "quick" ? await quickFolder(e, choice) : choice,
			}),
			"จัดหมวดแล้ว",
			{ messageId },
		);
	}
	if (["folder", "tags", "note", "title"].includes(action)) {
		await beginEdit(e, { action, id, version });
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
		if (!(await aiState(e)).enabled) return send(await aiCommand(e, "status"));
		await queueAI(e, "ai:" + update, id, false);
		return send("รอตรวจข้อมูลหน้าเว็บ");
	}
	valid(["confirm", "fav", "read"].includes(action));
	return show(
		e,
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
		"",
		{ messageId },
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
			await cancelContexts(e);
			return send("ยกเลิกแล้ว");
		case "/ai":
			if (arg === "on") {
				const status = await aiCommand(e, "status");
				const state = await settings(e);
				valid(state);
				const ref = await remember(e, "consent", {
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
			return send(
				"กำลังจัดไฟล์ JSON และ CSV คลังใหญ่อาจใช้หลายชั่วโมง และต้องส่งออกใหม่ถ้าเพิ่มหรือแก้รายการระหว่างนี้ หากต้องการไฟล์ทันที เปิด Mini App แล้วเลือกส่งออก JSON ในตั้งค่า",
			);
		case "/describe":
			return send(await describeAll(e, u.update_id));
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
		return show(e, send, row);
	}
	if (!p.urls.length) return send(help);
	const saved = await save(
		e,
		u.update_id,
		p,
		lease,
		state && pending?.action ? state : undefined,
	);
	for (const { row, added } of saved) {
		const status = added ? "บันทึกแล้ว" : "มีอยู่แล้ว";
		const plain = status + " · #" + row.id + " เปิดดูได้ใน Mini App";
		// The bookmark is saved, so a refused card is confirmed in plain text and
		// never hides the next link. Rate limits and unknown results still stop.
		const sent = await show(e, send, row, status)
			.catch((err) => {
				onlyRejected(err);
				return send(plain);
			})
			.catch(onlyRejected);
		// The card was sent before the page was read, so let that job refresh it.
		if (added && typeof sent === "number")
			await trackCard(e, row.id, sent).catch(() => {});
	}
	if (saved.length && p.skipped)
		await send("ข้าม " + p.skipped + " ลิงก์ เกิน 5 รายการ");
	if (saved.length && p.rejected)
		await send("ข้าม " + p.rejected + " ลิงก์ที่รูปแบบไม่ถูกต้อง");
}
function onlyRejected(err: unknown) {
	if (!(err instanceof Delivery) || err.message !== "rejected") throw err;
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
