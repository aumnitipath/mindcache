import { type Env, job, hash, owner, settings, sql } from "../../database/db";
import { valid } from "../../../shared/validation";
import { categories } from "../../url";
import { edit } from "../bookmarks/writes";
import { get } from "../bookmarks/queries";
import { ensureFolder } from "../folders/tree";
import { suggestionGuard } from "./guard";
import {
	invoke,
	type Provider,
	instructions,
	maxOutput,
} from "../../integrations/ai/provider";
// USD × 10^9. Standard text rates reviewed against the official model page.
export const price = {
	model: "gpt-5.6-luna",
	input: 200,
	output: 1200,
	reviewed: "2026-12-27",
	expires: "2027-01-27",
};
const cloudModel = "@cf/aisingapore/gemma-sea-lion-v4-27b-it";
const promptVersion = "1";
const money = (s: string) =>
	/^(0|[1-9]\d{0,5})(\.\d{1,9})?$/.test(s) ? Math.round(Number(s) * 1e9) : 0;
const dates = (now: number) => {
	const day = new Date(now + 7 * 3600000).toISOString().slice(0, 10);
	return { day, month: day.slice(0, 7) };
};
const remote = (e: Env) => !e.LOCAL_ONLY && e.AI_LIVE === "true";
function ready(e: Env, now: number) {
	if (!/^[1-9]\d{0,5}$/.test(e.AI_DAILY_CALLS)) return false;
	if (e.AI_PROVIDER === "cloudflare")
		return !!e.AI && e.AI_MODEL === cloudModel;
	return (
		e.AI_PROVIDER === "openai" &&
		e.ALLOW_OPENAI === "true" &&
		!!e.OPENAI_API_KEY?.trim() &&
		e.AI_MODEL === price.model &&
		now >= Date.parse(price.reviewed) &&
		now < Date.parse(price.expires) &&
		money(e.OPENAI_MONTHLY_CAP_USD) > 0 &&
		money(e.OPENAI_TOTAL_CAP_USD) > 0 &&
		/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(e.OPENAI_STOP_AT) &&
		Date.parse(e.OPENAI_STOP_AT) > now &&
		new Date(e.OPENAI_STOP_AT).toISOString() ===
			e.OPENAI_STOP_AT.replace("Z", ".000Z")
	);
}
export async function aiState(e: Env, now = Date.now()) {
	const state = await settings(e);
	const available = ready(e, now) && remote(e);
	const enabled =
		available && state?.provider === e.AI_PROVIDER && !!state.enabled;
	return {
		enabled,
		auto: enabled && !!state?.auto,
		available,
		reason: state?.reason,
	};
}

export async function aiReport(
	e: Env,
	cmd: string,
	now = Date.now(),
	epoch?: number,
) {
	const o = owner(e),
		p = e.AI_PROVIDER;
	await sql(
		e,
		"INSERT OR IGNORE INTO settings(owner_id,provider) VALUES(?,?)",
		o,
		p,
	).run();
	if (cmd === "off" || (await settings(e))?.provider !== p) {
		await e.DB.batch([
			sql(
				e,
				"UPDATE settings SET provider=?,enabled=0,auto=0,epoch=epoch+1 WHERE owner_id=?",
				p,
				o,
			),
			sql(
				e,
				"UPDATE jobs SET state='cancelled' WHERE owner_id=? AND kind='ai' AND state='pending'",
				o,
			),
			sql(
				e,
				"DELETE FROM suggestions WHERE bookmark_id IN (SELECT id FROM bookmarks WHERE owner_id=?)",
				o,
			),
			sql(
				e,
				"DELETE FROM bot_contexts WHERE owner_id=? AND purpose IN ('consent','suggestion')",
				o,
			),
		]);
	}
	if (cmd === "on" && ready(e, now) && remote(e))
		await sql(
			e,
			"UPDATE settings SET enabled=1,reason=NULL WHERE owner_id=? AND provider=? AND (epoch=? OR ? IS NULL)",
			o,
			p,
			epoch ?? null,
			epoch ?? null,
		).run();
	if (cmd === "auto on" || cmd === "auto off")
		await sql(
			e,
			"UPDATE settings SET epoch=epoch+iif(auto=1 AND ?=0,1,0),auto=? WHERE owner_id=? AND provider=? AND enabled=1",
			Number(cmd === "auto on"),
			Number(cmd === "auto on"),
			o,
			p,
		).run();
	const state = await aiState(e, now),
		{ day, month } = dates(now);
	const u = await sql(
		e,
		"SELECT sum(day=?) calls,sum(cost) total,sum(iif(month=?,cost,0)) monthly FROM ai_usage WHERE owner_id=?",
		day,
		month,
		o,
	).first<{ calls: number; total: number; monthly: number }>();
	const ai = [
		p,
		"enabled=" + state.enabled,
		"auto=" + state.auto,
		"วันนี้ " + (u?.calls || 0) + " ครั้ง",
		"ประมาณในแอป USD เดือน " +
			(u?.monthly || 0) / 1e9 +
			" สะสม " +
			(u?.total || 0) / 1e9,
		state.reason ||
			(!state.available ? "ตรวจ provider, binding, ราคา, วันหยุด และงบ" : "พร้อม"),
		"AI ส่งเฉพาะชื่อและคำอธิบายเว็บสาธารณะไปผู้ให้บริการ คำขอที่ส่งแล้วอาจมีค่าใช้จ่าย",
	].join("\n");
	return { ai, aiState: state };
}
export async function aiCommand(
	e: Env,
	cmd: string,
	now = Date.now(),
	epoch?: number,
) {
	return (await aiReport(e, cmd, now, epoch)).ai;
}
type Suggestion = { category: string; tags: string[]; summary_th: string };
function validate(v: Suggestion) {
	valid(
		v &&
			Object.keys(v).sort().join(",") === "category,summary_th,tags" &&
			categories.includes(v.category) &&
			Array.isArray(v.tags) &&
			v.tags.length <= 5 &&
			v.tags.every(
				(t) => typeof t === "string" && /^[\p{L}\p{M}\p{N}_-]{1,40}$/u.test(t),
			) &&
			typeof v.summary_th === "string" &&
			/[ก-๙]/.test(v.summary_th) &&
			v.summary_th.length <= 250,
	);
	return v;
}
export async function queueAI(e: Env, key: string, id: number, auto: boolean) {
	const state = await settings(e);
	if (
		state?.enabled &&
		state.provider === e.AI_PROVIDER &&
		ready(e, Date.now()) &&
		remote(e) &&
		(!auto || state.auto)
	)
		await job(e, key, "ai", {
			id,
			auto,
			provider: state.provider,
			epoch: state.epoch,
		}).run();
}
export async function suggest(
	e: Env,
	id: number,
	key: string,
	auto: boolean,
	now = Date.now(),
	provider: Provider = invoke,
	queued?: { provider: string; epoch: number },
) {
	const o = owner(e),
		p = e.AI_PROVIDER,
		model = e.AI_MODEL,
		s = await settings(e);
	const reason = async (msg: string) => {
		if (s)
			await sql(
				e,
				"UPDATE settings SET reason=? WHERE owner_id=? AND provider=? AND epoch=?",
				msg,
				o,
				s.provider,
				s.epoch,
			).run();
		return null;
	};
	if (
		!s?.enabled ||
		s.provider !== p ||
		(queued && (queued.provider !== p || queued.epoch !== s.epoch)) ||
		(auto && !s.auto) ||
		!ready(e, now) ||
		!remote(e)
	)
		return reason("ปิดอยู่หรือการตั้งค่าไม่พร้อม");
	const b = await sql(
		e,
		"SELECT public_title,description,version FROM bookmarks WHERE owner_id=? AND id=? AND deleted_at IS NULL",
		o,
		id,
	).first<{ public_title: string; description: string; version: number }>();
	if (!b?.public_title) return reason("ไม่มีข้อมูลสาธารณะ");
	const input = JSON.stringify({
		title: b.public_title.slice(0, 160),
		description: (b.description || "").slice(0, 320),
	});
	if (
		/[<>@?=&]|www\.|https?:|[a-z0-9-]+\.[a-z]{2,}|\d{7}|[a-z0-9_-]{30,}|password|token|secret|private|telegram/i.test(
			input,
		)
	)
		return reason("ข้ามข้อมูลที่อาจเป็นส่วนตัว");
	const digest = await hash(JSON.stringify([input, p, model, promptVersion]));
	const cached = await sql(
		e,
		"SELECT result FROM ai_cache WHERE owner_id=? AND hash=?",
		o,
		digest,
	).first<string>("result");
	let result: Suggestion;
	if (cached) result = validate(JSON.parse(cached));
	else {
		const open = p === "openai",
			{ day, month } = dates(now);
		const ceiling = open
			? (new TextEncoder().encode(instructions + input).length + 1024) *
					price.input +
				maxOutput * price.output
			: 0;
		// One INSERT evaluates both caps, daily count and current consent under D1's write lock.
		const reserved = await sql(
			e,
			"INSERT OR IGNORE INTO ai_usage SELECT ?,?,?,?,?,'reserved' WHERE EXISTS(SELECT 1 FROM settings JOIN bookmarks b USING(owner_id) WHERE owner_id=? AND provider=? AND epoch=? AND enabled=1 AND (auto=1 OR ?=0) AND b.id=? AND b.version=? AND b.deleted_at IS NULL) AND (SELECT count(*) FROM ai_usage WHERE owner_id=? AND day=?)<? AND (SELECT coalesce(sum(cost),0) FROM ai_usage WHERE owner_id=? AND month=?)<=? AND (SELECT coalesce(sum(cost),0) FROM ai_usage WHERE owner_id=?)<=?",
			key,
			o,
			day,
			month,
			ceiling,
			o,
			p,
			s.epoch,
			Number(auto),
			id,
			b.version,
			o,
			day,
			Number(e.AI_DAILY_CALLS),
			o,
			month,
			open
				? money(e.OPENAI_MONTHLY_CAP_USD) - ceiling
				: Number.MAX_SAFE_INTEGER,
			o,
			open ? money(e.OPENAI_TOTAL_CAP_USD) - ceiling : Number.MAX_SAFE_INTEGER,
		).run();
		if (!reserved.meta.changes) return reason("ถึงเพดานหรือคำขอซ้ำ");
		const last = await sql(
			e,
			`SELECT enabled,provider,epoch,auto FROM settings JOIN bookmarks b USING(owner_id)
			 WHERE owner_id=? AND b.id=? AND b.version=? AND b.deleted_at IS NULL`,
			o,
			id,
			b.version,
		).first<{
			enabled: number;
			provider: string;
			epoch: number;
			auto: number;
		}>();
		const dispatched = provider === invoke ? Date.now() : now;
		if (
			!last?.enabled ||
			last.provider !== p ||
			last.epoch !== s.epoch ||
			(auto && !last.auto) ||
			p !== e.AI_PROVIDER ||
			model !== e.AI_MODEL ||
			dates(dispatched).day !== day ||
			!ready(e, dispatched) ||
			!remote(e)
		)
			return reason("ยกเลิกก่อนส่ง");
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			const out = await Promise.race([
				provider(e, input),
				new Promise<never>((_, reject) => {
					timer = setTimeout(() => reject(Error("timeout")), 13000);
				}),
			]);
			if (
				!open ||
				[out.input, out.output].every(
					(n) => Number.isSafeInteger(n) && Number(n) >= 0,
				)
			) {
				const actual = open
					? Number(out.input) * price.input + Number(out.output) * price.output
					: 0;
				await sql(
					e,
					"UPDATE ai_usage SET status='done',cost=? WHERE request_id=? AND owner_id=?",
					actual,
					key,
					o,
				).run();
			}
			result = validate(JSON.parse(out.text));
		} catch (err) {
			const code = err instanceof Error ? err.message : "";
			return reason(
				/^(401|429|5\d\d|timeout)$/.test(code)
					? code
					: err instanceof SyntaxError
						? "JSON ผิดรูปแบบ"
						: "ผู้ให้บริการหรือผลลัพธ์ผิดพลาด",
			);
		} finally {
			clearTimeout(timer);
		}
	}
	const finished = provider === invoke ? Date.now() : now;
	if (
		p !== e.AI_PROVIDER ||
		model !== e.AI_MODEL ||
		!ready(e, finished) ||
		!remote(e)
	)
		return null;
	const ref = crypto.randomUUID();
	const encoded = JSON.stringify(result);
	const gate = `EXISTS(
		SELECT 1 FROM settings a JOIN bookmarks b USING(owner_id)
		WHERE a.owner_id=? AND a.provider=? AND a.epoch=? AND a.enabled=1
			AND (?=0 OR a.auto=1) AND b.id=? AND b.version=? AND b.deleted_at IS NULL
	)`;
	const args = [o, p, s.epoch, Number(auto), id, b.version];
	const written = await e.DB.batch([
		sql(
			e,
			`INSERT OR REPLACE INTO suggestions(bookmark_id,version,result) SELECT ?,?,? WHERE ${gate}`,
			id,
			b.version,
			encoded,
			...args,
		),
		sql(
			e,
			`DELETE FROM bot_contexts WHERE owner_id=? AND purpose='suggestion'
			AND json_extract(payload,'$.id')=? AND ${gate}`,
			o,
			id,
			...args,
		),
		sql(
			e,
			`INSERT INTO bot_contexts(owner_id,purpose,ref,payload,expires)
			SELECT ?,'suggestion',?,?,? WHERE ${gate}`,
			o,
			ref,
			JSON.stringify({
				id,
				version: b.version,
				provider: p,
				epoch: s.epoch,
				auto,
				result: encoded,
			}),
			Date.now() + 600000,
			...args,
		),
		...(!cached
			? [
					sql(
						e,
						`INSERT OR IGNORE INTO ai_cache SELECT ?,?,? WHERE ${gate}`,
						o,
						digest,
						encoded,
						...args,
					),
				]
			: []),
	]);
	return written[0].meta.changes ? { result, version: b.version, ref } : null;
}

export async function activeSuggestion(e: Env, ref: string) {
	const now = Date.now();
	if (!ready(e, now) || !remote(e)) return null;
	return sql(
		e,
		`SELECT bookmarks.id,bookmarks.version,bookmarks.folder_locked,s.result
		FROM bot_contexts c JOIN bookmarks ON bookmarks.owner_id=c.owner_id
			AND bookmarks.id=json_extract(c.payload,'$.id')
		JOIN suggestions s ON s.bookmark_id=bookmarks.id
		WHERE c.owner_id=? AND c.purpose='suggestion' AND c.ref=?
			AND bookmarks.deleted_at IS NULL AND ${suggestionGuard}`,
		owner(e),
		ref,
		ref,
		now,
		e.AI_PROVIDER,
	).first<{
		id: number;
		version: number;
		folder_locked: number;
		result: string;
	}>();
}

export async function accept(e: Env, ref: string) {
	const suggestion = await activeSuggestion(e, ref);
	valid(suggestion);
	const current = await get(e, suggestion.id);
	valid(current.version === suggestion.version && !current.deleted_at);
	const v = validate(JSON.parse(suggestion.result));
	const folder = suggestion.folder_locked
		? current.folder_id
		: await ensureFolder(e, [v.category]);
	return edit(
		e,
		current,
		{
			folder_id: folder,
			tags: [...new Set([...current.tags, ...v.tags])].slice(0, 20),
			summary: v.summary_th,
		},
		"ai",
		undefined,
		ref,
	);
}

export async function reject(e: Env, ref: string) {
	const now = Date.now();
	valid(ready(e, now) && remote(e));
	const o = owner(e);
	const [removed] = await e.DB.batch([
		sql(
			e,
			`DELETE FROM suggestions WHERE bookmark_id IN
			(SELECT bookmarks.id FROM bookmarks WHERE owner_id=? AND deleted_at IS NULL AND ${suggestionGuard})`,
			o,
			ref,
			now,
			e.AI_PROVIDER,
		),
		sql(
			e,
			"DELETE FROM bot_contexts WHERE owner_id=? AND purpose='suggestion' AND ref=?",
			o,
			ref,
		),
	]);
	valid(removed.meta.changes);
}
