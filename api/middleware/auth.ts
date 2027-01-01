import { type Env, hash, owner, sql } from "../database/db";
import { valid } from "../../shared/validation";
const encoder = new TextEncoder();
async function key(raw: BufferSource) {
	return crypto.subtle.importKey(
		"raw",
		raw,
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign", "verify"],
	);
}
export async function login(e: Env, raw: string, proof?: string) {
	const params = new URLSearchParams(raw),
		sig = params.get("hash");
	valid(
		sig &&
			/^[a-f0-9]{64}$/.test(sig) &&
			new Set(params.keys()).size === params.size,
	);
	params.delete("hash");
	params.sort();
	const data = Array.from(params, ([k, v]) => k + "=" + v).join("\n");
	const secret = await crypto.subtle.sign(
		"HMAC",
		await key(encoder.encode("WebAppData")),
		encoder.encode(e.TELEGRAM_BOT_TOKEN),
	);
	valid(
		await crypto.subtle.verify(
			"HMAC",
			await key(secret),
			Uint8Array.from(sig.match(/../g) ?? [], (x) => parseInt(x, 16)),
			encoder.encode(data),
		),
	);
	const now = Date.now(),
		age = Math.floor(now / 1000) - Number(params.get("auth_date"));
	valid(
		Number.isSafeInteger(age) &&
			age >= 0 &&
			(proof !== undefined || age <= 300) &&
			String(JSON.parse(params.get("user") ?? "{}").id) === owner(e),
	);
	const token = crypto.randomUUID() + crypto.randomUUID(),
		cookie = crypto.randomUUID();
	const bearer = await hash(token),
		digest = await hash(sig),
		bound = await hash(cookie);
	const result =
		proof === undefined
			? await sql(
					e,
					"INSERT OR IGNORE INTO sessions VALUES(?,?,?,?,?)",
					digest,
					owner(e),
					bearer,
					bound,
					now + 1800000,
				).run()
			: await sql(
					e,
					"UPDATE sessions SET bearer=?,proof=? WHERE init_hash=? AND proof=? AND owner_id=? AND expires>? AND bearer IS NOT NULL",
					bearer,
					bound,
					digest,
					await hash(proof),
					owner(e),
					now,
				).run();
	valid(result.meta.changes);
	return { token, cookie };
}
export async function authorize(e: Env, header: string) {
	if (!/^Bearer [a-f0-9-]{72}$/.test(header)) return false;
	const digest = await hash(header.slice(7));
	const expires = await sql(
		e,
		"SELECT expires FROM sessions WHERE owner_id=? AND bearer=? AND expires>?",
		owner(e),
		digest,
		Date.now(),
	).first<number>("expires");
	return expires === null ? false : { digest, expires };
}
