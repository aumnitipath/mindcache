export interface Env {
	DB: D1Database;
	SHORTCUT_DISABLED?: string;
	SHORTCUT_LIMITER?: {
		limit(options: { key: string }): Promise<{ success: boolean }>;
	};
	OWNER_TELEGRAM_ID: string;
	TELEGRAM_BOT_TOKEN: string;
	WEBHOOK_SECRET: string;
	PUBLIC_BASE_URL: string;
	FETCH_ALLOWLIST: string;
	AI_PROVIDER: string;
	AI_MODEL: string;
	ALLOW_OPENAI: string;
	OPENAI_API_KEY?: string;
	OPENAI_MONTHLY_CAP_USD: string;
	OPENAI_TOTAL_CAP_USD: string;
	OPENAI_STOP_AT: string;
	AI_DAILY_CALLS: string;
	AI_LIVE?: string;
	LOCAL_ONLY?: string;
	AI?: { run: (model: string, data: unknown) => Promise<unknown> };
}
export const sql = (e: Env, s: string, ...args: unknown[]) =>
	e.DB.prepare(s).bind(...args);
export async function all<T>(e: Env, s: string, ...args: unknown[]) {
	return (await sql(e, s, ...args).all<T>()).results;
}
export const owner = (e: Env) => e.OWNER_TELEGRAM_ID;
export const activeShortcut =
	"token_hash=? AND user_id=? AND scope='shortcut:save' AND revoked_at IS NULL AND expires_at>?";
export function configured(e: Env) {
	return !!(
		e.TELEGRAM_BOT_TOKEN &&
		e.WEBHOOK_SECRET &&
		/^[1-9]\d+$/.test(owner(e))
	);
}
export const settings = (e: Env) =>
	sql(e, "SELECT * FROM settings WHERE owner_id=?", owner(e)).first<{
		epoch: number;
		enabled: number;
		auto: number;
		provider: string;
		reason: string;
		conversation: string;
		ttl: number;
	}>();
export function job(
	e: Env,
	key: string,
	kind: string,
	payload: unknown,
	due = Date.now(),
) {
	return sql(
		e,
		"INSERT OR IGNORE INTO jobs(job_key,owner_id,kind,payload,due) VALUES(?,?,?,?,?)",
		key,
		owner(e),
		kind,
		JSON.stringify(payload),
		due,
	);
}
export async function hash(data: string) {
	return Array.from(
		new Uint8Array(
			await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data)),
		),
		(x) => x.toString(16).padStart(2, "0"),
	).join("");
}
export const maxJobAttempts = 3;
export type Job = {
	worker: string;
	job_key: string;
	kind: string;
	payload: string;
	attempts: number;
};
