import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import assert from "node:assert/strict";
import { health, baseUrl } from "./smoke.mjs";
function client(token) {
	return async (method, params = {}) => {
		const response = await fetch(
			"https://api.telegram.org/bot" + token + "/" + method,
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(params),
				signal: AbortSignal.timeout(32000),
				redirect: "error",
			},
		);
		const data = await response.json();
		assert(response.ok && data.ok === true);
		return data.result;
	};
}
export async function manage(action, vars, call, ask, check = health) {
	const me = await call("getMe"),
		info = await call("getWebhookInfo");
	assert(me.username);
	if (action === "status") {
		const u = info.url ? new URL(info.url) : null;
		const path =
			u?.pathname === "/telegram/webhook" ? u.pathname : "/[ซ่อน path อื่น]";
		console.log(
			u ? u.host + path : "ไม่มี webhook",
			info.pending_update_count,
			info.last_error_message ? "ส่งไม่สำเร็จ ตรวจการตั้งค่า" : "ปกติ",
		);
		return;
	}
	if (action === "pause") {
		assert(
			(await ask("พิมพ์ชื่อบอต " + me.username + " เพื่อหยุด webhook ")) ===
				me.username,
		);
		await call("deleteWebhook", { drop_pending_updates: false });
		return;
	}
	if (action === "owner") {
		assert(!info.url);
		const code = randomBytes(12).toString("hex"),
			expires = Date.now() + 180000;
		console.log("หลัง /start ให้ส่งรหัสนี้หา @" + me.username + " ภายใน 3 นาที", code);
		let offset;
		while (Date.now() < expires) {
			const updates = await call("getUpdates", {
				timeout: 20,
				offset,
				allowed_updates: ["message"],
			});
			for (const u of updates) {
				offset = u.update_id + 1;
				const m = u.message;
				if (
					m?.text === code &&
					m.chat.type === "private" &&
					m.from?.id === m.chat.id &&
					Date.now() < expires
				) {
					console.log(m.from.id);
					return;
				}
			}
		}
		throw Error("expired");
	}
	assert(action === "register");
	const base = baseUrl(vars.PUBLIC_BASE_URL);
	assert(
		base.startsWith("https://") &&
			/^[a-zA-Z0-9_-]{1,256}$/.test(vars.WEBHOOK_SECRET || "") &&
			/^[1-9]\d+$/.test(vars.OWNER_TELEGRAM_ID),
	);
	const url = base + "/telegram/webhook";
	assert(!info.url || info.url === url);
	await check(base);
	await call("setWebhook", {
		url,
		secret_token: vars.WEBHOOK_SECRET,
		allowed_updates: ["message", "callback_query"],
		drop_pending_updates: false,
	});
	const names = {
		start: "เริ่มต้น",
		help: "วิธีใช้",
		list: "ดูคลัง",
		search: "ค้นหา",
		folder: "หมวด",
		tags: "แท็ก",
		fav: "โปรด",
		unread: "ยังไม่อ่าน",
		random: "สุ่ม",
		stats: "สถิติ",
		remind: "ตั้งเตือน",
		reminders: "รายการเตือน",
		digest: "สรุปรายสัปดาห์",
		rss: "จัดการฟีด",
		check: "ตรวจลิงก์",
		describe: "หาคำอธิบายให้ลิงก์เก่า",
		expire: "ตั้งวันหมดอายุ",
		trash: "ถังขยะ",
		restore: "กู้คืน",
		automation: "งานอัตโนมัติ",
		app: "เปิด MindCache",
		shortcut: "ตั้งค่าคำสั่งลัด iPhone",
		shortcut_token: "ออก Token ใหม่และยกเลิกตัวเดิม",
		shortcut_revoke: "ยกเลิก Token คำสั่งลัด",
		export: "สำรอง",
		ai: "ผู้ช่วย AI",
		cancel: "ยกเลิก",
	};
	await call("setMyCommands", {
		commands: Object.entries(names).map(([command, description]) => ({
			command,
			description,
		})),
	});
	await call("setChatMenuButton", {
		menu_button: {
			type: "web_app",
			text: "MindCache",
			web_app: { url: base + "/app/" },
		},
	});
}
if (import.meta.main) {
	const terminal = createInterface({
		input: process.stdin,
		output: process.stdout,
	});
	try {
		const vars = parseEnv(await readFile(".dev.vars", "utf8"));
		assert(/^\d+:[\w-]+$/.test(vars.TELEGRAM_BOT_TOKEN));
		await manage(process.argv[2], vars, client(vars.TELEGRAM_BOT_TOKEN), (q) =>
			terminal.question(q),
		);
	} catch {
		console.error(
			"หยุดทำรายการ ตรวจค่าใน .dev.vars, webhook เดิม, การยืนยัน และสถานะบอต",
		);
		process.exitCode = 1;
	} finally {
		terminal.close();
	}
}
