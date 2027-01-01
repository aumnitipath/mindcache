import { type Env, owner, settings, sql } from "../../database/db";
import { valid } from "../../../shared/validation";
import type { Filter } from "../../modules/bookmarks/queries";

type Contexts = {
	page: { filter: Filter; page: number };
	consent: { provider: string; epoch: number };
};

export async function remember<K extends keyof Contexts>(
	e: Env,
	purpose: K,
	data: Contexts[K],
) {
	const ref = crypto.randomUUID();
	await sql(
		e,
		"INSERT INTO bot_contexts(owner_id,purpose,ref,payload,expires) VALUES(?,?,?,?,?)",
		owner(e),
		purpose,
		ref,
		JSON.stringify(data),
		Date.now() + 600000,
	).run();
	return ref;
}

export async function readContext<K extends keyof Contexts>(
	e: Env,
	purpose: K,
	ref: string,
): Promise<Contexts[K]> {
	const query = purpose === "consent" ? "DELETE FROM" : "SELECT payload FROM";
	const payload = await sql(
		e,
		query +
			" bot_contexts WHERE owner_id=? AND purpose=? AND ref=? AND expires>?" +
			(purpose === "consent" ? " RETURNING payload" : ""),
		owner(e),
		purpose,
		ref,
		Date.now(),
	).first<string>("payload");
	if (payload) return JSON.parse(payload);
	// Only pre-upgrade buttons use the single conversation slot.
	const legacy = await settings(e);
	valid(legacy?.conversation && legacy.ttl > Date.now());
	const data = JSON.parse(legacy.conversation);
	valid(data?.ref === ref);
	if (purpose === "page") {
		valid(data.filter);
		return { filter: data.filter, page: data.filter.page } as Contexts[K];
	}
	valid(!data.filter && data.provider && Number.isInteger(data.epoch));
	const consumed = await sql(
		e,
		"UPDATE settings SET conversation=NULL,ttl=NULL WHERE owner_id=? AND conversation=? AND ttl=? AND ttl>?",
		owner(e),
		legacy.conversation,
		legacy.ttl,
		Date.now(),
	).run();
	valid(consumed.meta.changes);
	return data;
}

export async function beginEdit(
	e: Env,
	data: { action: string; id: number; version: number },
) {
	const now = Date.now();
	await e.DB.batch([
		// Preserve an unexpired legacy button before reusing its slot for an edit.
		sql(
			e,
			`INSERT OR IGNORE INTO bot_contexts(owner_id,purpose,ref,payload,expires)
			SELECT owner_id, CASE WHEN json_extract(conversation,'$.filter') IS NULL THEN 'consent' ELSE 'page' END,
				json_extract(conversation,'$.ref'),conversation,ttl FROM settings
			WHERE owner_id=? AND ttl>? AND json_extract(conversation,'$.ref') IS NOT NULL`,
			owner(e),
			now,
		),
		sql(
			e,
			"INSERT INTO settings(owner_id,conversation,ttl) VALUES(?,?,?) ON CONFLICT(owner_id) DO UPDATE SET conversation=excluded.conversation,ttl=excluded.ttl",
			owner(e),
			JSON.stringify(data),
			now + 600000,
		),
	]);
}

export async function cancelContexts(e: Env) {
	await e.DB.batch([
		sql(
			e,
			"UPDATE settings SET conversation=NULL,ttl=NULL WHERE owner_id=?",
			owner(e),
		),
		sql(
			e,
			"DELETE FROM bot_contexts WHERE owner_id=? AND purpose IN ('page','consent')",
			owner(e),
		),
	]);
}
