import {
	activeShortcut,
	configured,
	type Env,
	hash,
	owner,
	sql,
} from "../../database/db";
import { saveShortcut } from "../bookmarks/writes";
import { limited } from "../../fetch";
import { parse } from "../../url";

export async function manageShortcut(
	e: Env,
	command: string,
	update: number,
	lease: string,
) {
	if (command !== "/shortcut_revoke" && e.SHORTCUT_DISABLED === "true")
		return "ปิดรับข้อมูลจากคำสั่งลัดชั่วคราว ยังใช้ /shortcut_revoke ได้";
	if (command === "/shortcut")
		return [
			"สร้าง Save to MindCache ในแอปคำสั่งลัด แล้วเปิดใช้ในแผ่นแชร์",
			"ส่ง POST ไปที่ " + e.PUBLIC_BASE_URL + "/api/shortcut/save",
			"Authorization: Bearer <token>",
			'JSON {"content":"ข้อความหรือลิงก์","source":"ios_shortcut"}',
			"/shortcut_token ออก Token ใหม่และยกเลิกตัวเดิมทันที",
			"/shortcut_revoke ยกเลิก Token",
			"Token เป็นความลับ ห้ามแชร์คำสั่งลัดที่มี Token",
		].join("\n");
	const now = Date.now();
	const raw =
		command === "/shortcut_token"
			? "mcsc_" +
				Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
					b.toString(16).padStart(2, "0"),
				).join("")
			: null;
	// Finalize the Telegram update in the same batch so replays cannot rotate a second time.
	const claim =
		"EXISTS(SELECT 1 FROM processed_updates WHERE update_id=? AND nonce=?)";
	const batch = [
		sql(
			e,
			`UPDATE shortcut_tokens SET revoked_at=? WHERE user_id=? AND scope='shortcut:save' AND revoked_at IS NULL AND ${claim}`,
			now,
			owner(e),
			update,
			lease,
		),
	];
	if (raw)
		batch.push(
			sql(
				e,
				`INSERT INTO shortcut_tokens(user_id,token_hash,scope,created_at,expires_at)
 SELECT ?,?,'shortcut:save',?,? WHERE ${claim}`,
				owner(e),
				await hash(raw),
				now,
				now + 90 * 86400000,
				update,
				lease,
			),
		);
	batch.push(
		sql(
			e,
			"UPDATE processed_updates SET nonce='done' WHERE update_id=? AND nonce=?",
			update,
			lease,
		),
	);
	const results = await e.DB.batch(batch);
	if (!results.at(-1)?.meta.changes) throw Error("Shortcut command superseded");
	return raw
		? "Token ลับสำหรับบันทึกเท่านั้น อายุ 90 วัน ตัวเดิมใช้ไม่ได้แล้ว\n" +
				raw +
				"\nแสดงครั้งเดียว ห้ามแชร์ Token หรือคำสั่งลัดที่ฝัง Token คัดลอกแล้วลบข้อความนี้ หากรั่วให้ใช้ /shortcut_revoke"
		: "ยกเลิก Token ของคำสั่งลัดแล้ว";
}

function failure(status: number, message: string, retry?: number) {
	return Response.json(
		{ success: false, message },
		{
			status,
			headers: {
				"Cache-Control": "no-store",
				...(retry ? { "Retry-After": String(retry) } : {}),
			},
		},
	);
}

async function authorizeShortcut(e: Env, req: Request) {
	const unauthorized = () => failure(401, "Invalid or expired Shortcut token");
	const header = req.headers.get("Authorization") ?? "";
	if (!/^Bearer mcsc_[0-9a-f]{64}$/.test(header)) return unauthorized();
	const digest = await hash(header.slice(7)),
		now = Date.now();
	// Only a live credential can consume quota. A single conditional write prevents races across locations.
	const params = [digest, owner(e), now];
	const cutoff = now - 60000;
	const used = await sql(
		e,
		`UPDATE shortcut_tokens SET last_used_at=?,
 attempts=CASE WHEN window_start<=? THEN 1 ELSE attempts+1 END,
 window_start=CASE WHEN window_start<=? THEN ? ELSE window_start END
 WHERE ${activeShortcut} AND (window_start<=? OR attempts<20)`,
		now,
		cutoff,
		cutoff,
		now,
		...params,
		cutoff,
	).run();
	if (used.meta.changes) return digest;
	const active = await sql(
		e,
		`SELECT window_start FROM shortcut_tokens WHERE ${activeShortcut}`,
		...params,
	).first<{ window_start: number }>();
	return active
		? failure(
				429,
				"Too many saves",
				Math.max(1, Math.ceil((active.window_start + 60000 - now) / 1000)),
			)
		: unauthorized();
}

export async function shortcutRequest(e: Env, req: Request) {
	try {
		const url = new URL(req.url);
		const local =
			e.LOCAL_ONLY === "true" &&
			["127.0.0.1", "localhost"].includes(url.hostname);
		if (
			(!local &&
				(url.protocol !== "https:" || url.origin !== e.PUBLIC_BASE_URL)) ||
			req.headers.has("Origin") ||
			req.headers.get("Sec-Fetch-Site") === "cross-site"
		)
			return failure(403, "Shortcut requests only");
		if (!configured(e) || e.SHORTCUT_DISABLED === "true")
			return failure(503, "Shortcut unavailable");
		if (
			e.SHORTCUT_LIMITER &&
			!(
				await e.SHORTCUT_LIMITER.limit({
					key: req.headers.get("CF-Connecting-IP") ?? "local",
				})
			).success
		)
			return failure(429, "Too many requests", 60);
		const digest = await authorizeShortcut(e, req);
		if (typeof digest !== "string") return digest;
		if (
			req.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !==
			"application/json"
		)
			return failure(415, "Expected application/json");
		if (!req.body) return failure(400, "Missing JSON body");
		const raw = await limited(req.body, 16384).catch(() => null);
		if (raw === null) return failure(413, "Request body exceeds 16 KiB");
		let body: { source?: unknown; content?: unknown } | null;
		try {
			body = JSON.parse(raw);
		} catch {
			return failure(400, "Malformed JSON");
		}
		if (
			body?.source !== "ios_shortcut" ||
			typeof body.content !== "string" ||
			Object.keys(body).length !== 2
		)
			return failure(400, "Expected content and source ios_shortcut");
		const content = body.content.trim();
		if (
			!content ||
			body.content.length > 4096 ||
			content.includes("\0") ||
			/[\uD800-\uDFFF]/u.test(content) ||
			/mcsc_[a-f0-9]{64}/i.test(content)
		)
			return failure(400, "Invalid or empty content");
		// A standalone URL can legitimately end with punctuation, including signed parameters.
		const direct = /^https?:\/\/\S+$/i.test(content);
		const parsed = parse({
			text: content,
			entities: direct
				? [{ type: "url", offset: 0, length: content.length }]
				: [],
		});
		if (parsed.rejected || parsed.skipped)
			return failure(400, "Expected at most five valid HTTP(S) URLs");
		const saved = await saveShortcut(e, parsed, body.content, digest);
		if (!saved.length) return failure(401, "Invalid or expired Shortcut token");
		const items = saved.map(({ row, added }) => ({
			id: String(row.id),
			type: row.original_url ? "url" : "text",
			status: added ? "saved" : "already_saved",
		}));
		const data = items.find((i) => i.status === "saved") ?? items[0];
		return Response.json(
			{
				success: true,
				data,
				...(items.length > 1 ? { items } : {}),
				message:
					data.status === "saved"
						? "Saved to MindCache"
						: "Already saved to MindCache",
			},
			{ headers: { "Cache-Control": "no-store" } },
		);
	} catch {
		return failure(503, "Unable to save. Try again later.");
	}
}
