import { suggestionGuard } from "../ai/guard";
import { activeShortcut, type Env, hash, owner, sql } from "../../database/db";
import { permitted } from "../../fetch";
import { Invalid, str, valid, positive } from "../../../shared/validation";
import { rule, type parse } from "../../url";
import { url } from "../../../shared/url";
import {
	cleanTags,
	itemKey,
	normalize,
	type Patch,
	type Row,
	type Item,
} from "../../../shared/bookmarks";

import { projection, type Stored, decode, get } from "./queries";
import { ensureFolder, folderByTag } from "../folders/tree";
function tagStatements(e: Env, stamp: string, names: string[]) {
	const encoded = JSON.stringify(cleanTags(names));
	return [
		sql(
			e,
			"DELETE FROM bookmark_tags WHERE bookmark_id IN (SELECT id FROM bookmarks WHERE owner_id=? AND stamp=?)",
			owner(e),
			stamp,
		),
		sql(
			e,
			"INSERT OR IGNORE INTO tags(owner_id,name) SELECT ?,value FROM json_each(?) WHERE EXISTS(SELECT 1 FROM bookmarks WHERE owner_id=? AND stamp=?)",
			owner(e),
			encoded,
			owner(e),
			stamp,
		),
		sql(
			e,
			"INSERT OR IGNORE INTO bookmark_tags SELECT b.id,t.id FROM bookmarks b JOIN tags t ON t.owner_id=b.owner_id WHERE b.owner_id=? AND b.stamp=? AND t.name IN (SELECT value FROM json_each(?))",
			owner(e),
			stamp,
			encoded,
		),
	];
}
type PendingEdit = { conversation: string; ttl: number };
async function storageKey(i: Item) {
	const key = itemKey(i);
	return i.original_url ? key : "text:" + (await hash(key));
}
type FeedTarget = { id: number; folder_id: number; due: number };
type Entry =
	| {
			kind: "telegram";
			update: number;
			lease?: string;
			pendingEdit?: PendingEdit;
	  }
	| { kind: "shortcut"; digest: string }
	| { kind: "capture"; digest: string; folderId?: number }
	| { kind: "import"; feed?: FeedTarget };

function shouldQueueMetadata(e: Env, kind: Entry["kind"], raw: string) {
	if (!raw || kind === "import") return false;
	if (kind === "telegram") return true;
	if (e.LOCAL_ONLY === "true" || !e.FETCH_ALLOWLIST?.trim()) return false;
	if (kind === "shortcut") return true;
	try {
		permitted(raw, e.FETCH_ALLOWLIST);
		return true;
	} catch {
		// A capture can be saved even when its URL cannot be fetched.
		return false;
	}
}

async function insert(e: Env, items: Item[], entry: Entry) {
	const nonce = crypto.randomUUID(),
		o = owner(e);
	const batch: D1PreparedStatement[] = [];
	const { update, lease, pendingEdit } = entry.kind === "telegram" ? entry : {};
	const capture = entry.kind === "capture";
	const folderId = capture ? entry.folderId : undefined;
	// Recheck credentials after streaming the request, inside the transaction.
	let writeGate = "1";
	const writeArgs: (number | string)[] = [];
	if (entry.kind === "import" && entry.feed) {
		// A feed can be paused, moved or removed while its response is in flight.
		writeGate = `EXISTS(SELECT 1 FROM feeds f JOIN settings s ON s.owner_id=f.owner_id
			WHERE f.owner_id=? AND f.id=? AND f.folder_id=? AND f.due=? AND s.automation=1)`;
		writeArgs.push(o, entry.feed.id, entry.feed.folder_id, entry.feed.due);
		batch.push(sql(e, `SELECT 1 WHERE ${writeGate}`, ...writeArgs));
	}
	if (entry.kind === "shortcut" || capture) {
		writeGate = capture
			? "EXISTS(SELECT 1 FROM sessions WHERE bearer=? AND owner_id=? AND expires>?)"
			: `EXISTS(SELECT 1 FROM shortcut_tokens WHERE ${activeShortcut})`;
		writeArgs.push(entry.digest, o, Date.now());
		batch.push(sql(e, `SELECT 1 WHERE ${writeGate}`, ...writeArgs));
	}
	if (folderId !== undefined) {
		writeGate += " AND EXISTS(SELECT 1 FROM folders WHERE owner_id=? AND id=?)";
		writeArgs.push(o, folderId);
		batch.push(sql(e, `SELECT 1 WHERE ${writeGate}`, ...writeArgs));
	}
	if (update !== undefined)
		batch.push(
			sql(
				e,
				"INSERT INTO processed_updates VALUES(?,?,?) ON CONFLICT(update_id) DO UPDATE SET nonce=excluded.nonce WHERE processed_updates.nonce=?",
				update,
				nonce,
				Date.now(),
				lease ?? null,
			),
		);
	// Consume only the edit observed by this update, atomically with the save.
	if (update !== undefined && pendingEdit)
		batch.push(
			sql(
				e,
				`UPDATE settings SET conversation=NULL,ttl=NULL WHERE owner_id=? AND conversation=? AND ttl=?
AND EXISTS(SELECT 1 FROM processed_updates WHERE update_id=? AND nonce=?)`,
				o,
				pendingEdit.conversation,
				pendingEdit.ttl,
				update,
				nonce,
			),
		);
	// A hashtag is a folder choice only for links and text sent by the owner.
	// Imports and the Mini App already carry a folder. One message shares its tags.
	const tagged = items[0]?.tags ?? [];
	const chosen =
		folderId ??
		((entry.kind === "telegram" || entry.kind === "shortcut") && tagged.length
			? await folderByTag(e, tagged)
			: null);
	const indices: { write: number; read: number }[] = [];
	const paths = new Map<string, number>();
	for (const item of items) {
		let i: Item;
		try {
			i = normalize(item);
		} catch (err) {
			// URL parsing and percent decoding can also throw non-Invalid errors.
			if (capture) throw new Invalid();
			throw err;
		}
		const key = await storageKey(i),
			path = JSON.stringify(i.path);
		let gate = writeGate;
		const gateArgs = [...writeArgs];
		let folderSql = "?";
		let folderArgs: (string | number)[];
		if (chosen !== null) {
			folderArgs = [chosen];
		} else if (entry.kind === "shortcut" || capture) {
			// A duplicate must not create an unused Inbox.
			if (capture) {
				gate +=
					" AND NOT EXISTS(SELECT 1 FROM bookmarks WHERE owner_id=? AND canonical_url=?)";
				gateArgs.push(o, key);
			}
			valid(i.path.length === 1);
			folderArgs = [o, i.path[0]];
			if (!paths.has(path)) {
				batch.push(
					sql(
						e,
						`INSERT OR IGNORE INTO folders(owner_id,name,parent_id) SELECT ?,?,NULL WHERE ${gate}`,
						...folderArgs,
						...gateArgs,
					),
				);
				paths.set(path, 0);
			}
			folderSql =
				"(SELECT id FROM folders WHERE owner_id=? AND name=? AND ifnull(parent_id,0)=0)";
		} else {
			const feedFolder =
				entry.kind === "import" ? entry.feed?.folder_id : undefined;
			const folder =
				feedFolder ?? paths.get(path) ?? (await ensureFolder(e, i.path));
			paths.set(path, folder);
			folderArgs = [folder];
		}
		const stamp = crypto.randomUUID();
		const write = batch.length;
		batch.push(
			sql(
				e,
				`INSERT INTO bookmarks(owner_id,original_url,canonical_url,title,note,folder_id,favorite,is_read,created_at,deleted_at,summary,stamp,source${chosen ? ",folder_locked" : ""})
SELECT ?,?,?,?,?,${folderSql},?,?,?,?,?,?,?${chosen ? ",1" : ""} WHERE ${gate} AND (? IS NULL OR EXISTS(SELECT 1 FROM processed_updates WHERE update_id=? AND nonce=?))
ON CONFLICT(owner_id,canonical_url) DO NOTHING`,
				o,
				i.original_url,
				key,
				i.title,
				i.note,
				...folderArgs,
				i.favorite,
				i.is_read,
				i.created_at,
				i.deleted_at,
				i.summary,
				stamp,
				entry.kind === "import" ? "manual" : "rule",
				...gateArgs,
				update ?? null,
				update ?? null,
				nonce,
			),
		);
		if (i.capture_source)
			batch.push(
				sql(
					e,
					"UPDATE bookmarks SET capture_source=?,original_content=? WHERE owner_id=? AND stamp=?",
					i.capture_source,
					i.original_content,
					o,
					stamp,
				),
			);
		if (i.tags.length) batch.push(...tagStatements(e, stamp, i.tags));
		if (shouldQueueMetadata(e, entry.kind, i.original_url))
			batch.push(
				sql(
					e,
					`INSERT INTO jobs(job_key,owner_id,kind,payload,due) SELECT ?,?,'metadata',json_object('id',id),? FROM bookmarks WHERE owner_id=? AND stamp=?`,
					stamp,
					o,
					Date.now(),
					o,
					stamp,
				),
			);
		indices.push({ write, read: batch.length });
		batch.push(sql(e, projection + " AND b.canonical_url=?", o, key));
	}
	if (!batch.length) return [];
	const results = await e.DB.batch<Stored>(batch);
	if ((entry.kind === "shortcut" || capture) && !results[0].results.length)
		return [];
	if (entry.kind === "import" && entry.feed) valid(results[0].results.length);
	if (folderId !== undefined) valid(results[1].results.length);
	if (update !== undefined && !results[0].meta.changes) return [];
	return indices.map(({ write, read }) => ({
		added: !!results[write].meta.changes,
		row: decode(results[read].results[0]),
	}));
}
type Parsed = Pick<
	ReturnType<typeof parse>,
	"urls" | "tags" | "note" | "skipped"
>;
function bookmarkItems(p: Parsed) {
	return p.urls.map((raw) => ({
		original_url: raw,
		title: url(raw).hostname,
		path: [rule(raw)],
		tags: p.tags,
		note: p.note,
		created_at: Date.now(),
		deleted_at: null,
		summary: null,
		favorite: 0,
		is_read: 0,
	}));
}
export function save(
	e: Env,
	id: number,
	p: Parsed,
	lease?: string,
	pendingEdit?: PendingEdit,
) {
	return insert(e, bookmarkItems(p), {
		kind: "telegram",
		update: id,
		lease,
		pendingEdit,
	});
}
export async function captureBookmark(
	e: Env,
	input: Record<string, unknown>,
	digest: string,
) {
	valid(
		!Array.isArray(input) &&
			Object.keys(input).every((key) =>
				["url", "note", "tags", "folder_id"].includes(key),
			),
	);
	const { url, note = "", tags = [], folder_id } = input;
	valid(
		typeof url === "string" && typeof note === "string" && Array.isArray(tags),
	);
	const clean = (v: unknown) =>
		typeof v === "string" && !v.includes("\0") && !/[\uD800-\uDFFF]/u.test(v);
	valid(clean(url) && clean(note) && tags.every(clean));
	const folderId = folder_id === undefined ? undefined : positive(folder_id);
	const [saved] = await insert(
		e,
		[
			{
				original_url: url,
				title: "",
				note,
				tags,
				path: ["Inbox"],
				favorite: 0,
				is_read: 0,
				created_at: Date.now(),
				deleted_at: null,
				summary: null,
			},
		],
		{ kind: "capture", digest, folderId },
	);
	if (!saved) return null;
	const { id, version, deleted_at } = saved.row;
	return {
		status: saved.added
			? "added"
			: deleted_at === null
				? "duplicate"
				: "trashed",
		id,
		version,
	};
}
export async function saveShortcut(
	e: Env,
	p: Parsed,
	content: string,
	digest: string,
) {
	const capture = {
		capture_source: "ios_shortcut" as const,
		original_content: content,
	};
	const text = content.trim();
	if (p.urls.length) {
		const saved = await insert(
			e,
			bookmarkItems(p).map((i) => ({ ...i, ...capture })),
			{ kind: "shortcut", digest },
		);
		if (
			!saved.length ||
			(!p.note && !p.tags.length) ||
			saved.some(
				({ added, row }) => added || row.original_content?.trim() === text,
			)
		)
			return saved;
		// Keep distinct prose when every link already exists, without editing old notes.
	}
	return insert(
		e,
		[
			{
				...capture,
				original_url: "",
				title: Array.from(text.split(/\r?\n/)[0]).slice(0, 80).join(""),
				path: ["Inbox"],
				tags: p.tags,
				note: text.length <= 1500 ? text : "",
				created_at: Date.now(),
				deleted_at: null,
				summary: null,
				favorite: 0,
				is_read: 0,
			},
		],
		{ kind: "shortcut", digest },
	);
}
export async function merge(
	e: Env,
	raw: Item[],
	commit: boolean,
	feed?: FeedTarget,
) {
	valid(Array.isArray(raw) && raw.length <= 10);
	const items = raw.map(normalize);
	if (commit)
		return (await insert(e, items, { kind: "import", feed })).filter(
			(x) => x.added,
		).length;
	const keys = [...new Set(await Promise.all(items.map(storageKey)))];
	const found = await sql(
		e,
		"SELECT count(*) n FROM bookmarks WHERE owner_id=? AND canonical_url IN (SELECT value FROM json_each(?))",
		owner(e),
		JSON.stringify(keys),
	).first<number>("n");
	return keys.length - (found ?? 0);
}
export async function edit(
	e: Env,
	r: Pick<Row, "id" | "version">,
	p: Patch,
	source = "manual",
	reply?: PendingEdit & { updateId: number; lease: string },
	suggestionRef?: string,
) {
	valid(p && typeof p === "object" && Object.keys(p).length);
	const current = await get(e, r.id);
	valid(current.version === positive(r.version));
	const ai = source === "ai";
	if (ai) valid(suggestionRef);
	const tags = p.tags === undefined ? undefined : cleanTags(p.tags);
	const changeTags =
		tags !== undefined &&
		(tags.length !== current.tags.length ||
			tags.some((t) => !current.tags.includes(t)));

	const fields = ["version=version+1", "stamp=?"],
		stamp = crypto.randomUUID(),
		args: unknown[] = [stamp];
	for (const [k, v] of Object.entries(p)) {
		if (k === "tags") continue;
		valid(
			[
				"title",
				"note",
				"folder_id",
				"favorite",
				"is_read",
				"deleted_at",
				"summary",
			].includes(k),
		);
		let normalized = v;
		if (k === "folder_id") {
			valid(
				await sql(
					e,
					"SELECT 1 FROM folders WHERE owner_id=? AND id=?",
					owner(e),
					positive(v),
				).first(),
			);
		} else if (k === "favorite" || k === "is_read") valid(v === 1 || v === 0);
		else if (k === "deleted_at") valid(v === null || positive(v));
		else {
			normalized = str(v, k === "note" ? 1500 : 250);
			valid(k !== "title" || normalized);
		}
		if (normalized === current[k as keyof Patch]) continue;
		if (k === "folder_id" && ai)
			fields.push("folder_id=iif(folder_locked=1,folder_id,?)");
		else fields.push(k + "=?");
		args.push(normalized);
		if (k === "title" || k === "folder_id") {
			fields.push((k === "title" ? "title" : "folder") + "_locked=1");
		}
	}
	if (fields.length === 2 && !changeTags && !reply && !ai) return current;
	if (ai) fields.push("source=iif(source='manual',source,'ai')");
	else if (
		fields.includes("title_locked=1") ||
		fields.includes("folder_locked=1")
	)
		fields.push("source='manual'");
	// A retried edit must never be reinterpreted as a new link after a partial write.
	const guard = ai
		? " AND deleted_at IS NULL AND " + suggestionGuard
		: reply
			? ` AND EXISTS(SELECT 1 FROM settings WHERE owner_id=? AND conversation=? AND ttl=?)
AND EXISTS(SELECT 1 FROM processed_updates WHERE update_id=? AND nonce=?)`
			: "";
	const batch = [
		sql(
			e,
			"UPDATE bookmarks SET " +
				fields.join(",") +
				" WHERE id=? AND owner_id=? AND version=?" +
				guard,
			...args,
			positive(r.id),
			owner(e),
			positive(r.version),
			...(ai
				? [suggestionRef, Date.now(), e.AI_PROVIDER]
				: reply
					? [
							owner(e),
							reply.conversation,
							reply.ttl,
							reply.updateId,
							reply.lease,
						]
					: []),
		),
		...(changeTags ? tagStatements(e, stamp, tags) : []),
		...(ai
			? [
					sql(
						e,
						"DELETE FROM bot_contexts WHERE owner_id=? AND purpose='suggestion' AND ref=? AND EXISTS(SELECT 1 FROM bookmarks WHERE owner_id=? AND stamp=?)",
						owner(e),
						suggestionRef,
						owner(e),
						stamp,
					),
				]
			: []),
	];
	if (reply) {
		const changed =
			" AND EXISTS(SELECT 1 FROM bookmarks WHERE owner_id=? AND stamp=?)";
		batch.push(
			sql(
				e,
				"UPDATE settings SET conversation=NULL,ttl=NULL WHERE owner_id=?" +
					changed,
				owner(e),
				owner(e),
				stamp,
			),
			sql(
				e,
				"UPDATE processed_updates SET nonce='done' WHERE update_id=? AND nonce=?" +
					changed,
				reply.updateId,
				reply.lease,
				owner(e),
				stamp,
			),
		);
	}
	const result = await e.DB.batch(batch);
	valid(result[0].meta.changes);
	return get(e, r.id);
}
