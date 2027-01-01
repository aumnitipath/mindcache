import { SaxesParser } from "saxes";
import { type Env, owner, sql } from "../../database/db";
import { valid } from "../../../shared/validation";
import { merge } from "../bookmarks/writes";
import type { Item } from "../../../shared/bookmarks";
import { canonical, url } from "../../../shared/url";
import { publicFetch } from "../../fetch";
type Entry = { guid: string; title: string; link: string };
const localName = (name: string) => name.slice(name.lastIndexOf(":") + 1);
function parseFeed(xml: string) {
	let partial = false;
	valid(xml.length <= 131072 && !/<!DOCTYPE|<!ENTITY/i.test(xml));
	const parser = new SaxesParser();
	const entries: Entry[] = [];
	let item: Entry | undefined,
		field = "",
		depth = 0,
		root = "";
	parser.on("doctype", () => {
		throw Error("doctype");
	});
	parser.on("opentag", (node) => {
		valid(++depth <= 32);
		field = localName(node.name);
		if (depth === 1) root = field;
		if (["item", "entry"].includes(field))
			item = { guid: "", title: "", link: "" };
		if (
			item &&
			field === "link" &&
			(!node.attributes.rel || node.attributes.rel === "alternate") &&
			node.attributes.href
		)
			item.link = node.attributes.href;
	});
	function append(t: string) {
		if (!item) return;
		if (field === "id" || field === "guid") item.guid += t;
		if (field === "title") item.title += t;
		if (field === "link") item.link += t;
	}
	parser.on("text", append);
	parser.on("cdata", append);
	parser.on("closetag", (node) => {
		depth--;
		field = "";
		if (item && ["entry", "item"].includes(localName(node.name))) {
			item.link = item.link.trim();
			try {
				canonical(item.link);
				if (entries.length < 20) entries.push(item);
				else partial = true;
			} catch {}
			item = undefined;
		}
	});
	parser.write(xml).close();
	valid(["feed", "rss", "RDF"].includes(root));
	return { entries, partial };
}
export function feedItems(xml: string) {
	return parseFeed(xml).entries;
}
// Both seeded states stay truthy for previous Workers (0 means unseeded).
export const partialFeed = 2;
type Feed = {
	id: number;
	folder_id: number;
	seeded: number;
	due: number;
	url: string;
	etag: string;
	modified: string;
};
const feed = (e: Env, id: number) =>
	sql(
		e,
		"SELECT * FROM feeds WHERE owner_id=? AND id=?",
		owner(e),
		id,
	).first<Feed>();
export async function ingest(e: Env, id: number, xml: string) {
	const f = await feed(e, id);
	valid(f);
	return (await store(e, f, xml)).count;
}
async function store(e: Env, f: Feed, xml: string, headers?: Headers) {
	const { id } = f;
	const { entries, partial } = parseFeed(xml);
	const seen = entries.length
		? await e.DB.batch(
				entries.map((x) =>
					sql(
						e,
						"SELECT 1 FROM feed_items WHERE feed_id=? AND (guid=? OR url=?)",
						id,
						x.guid.trim() || canonical(x.link),
						canonical(x.link),
					),
				),
			)
		: [];
	const ids = new Set<string>(),
		links = new Set<string>();
	const fresh = entries.filter((entry, i) => {
		const link = canonical(entry.link),
			guid = entry.guid.trim() || link;
		if (seen[i].results.length || ids.has(guid) || links.has(link))
			return false;
		ids.add(guid);
		links.add(link);
		return true;
	});
	let count = 0;
	if (f.seeded) {
		const items: Item[] = fresh.map((x) => ({
			original_url: x.link,
			title: x.title.trim().slice(0, 250) || url(x.link).hostname,
			path: ["Inbox"],
			tags: [],
			note: "",
			created_at: Date.now(),
			deleted_at: null,
			is_read: 0,
			favorite: 0,
			summary: null,
		}));
		for (let i = 0; i < items.length; i += 10)
			count += await merge(e, items.slice(i, i + 10), true, f);
	}
	const active = `EXISTS(SELECT 1 FROM feeds f JOIN settings s ON s.owner_id=f.owner_id
		WHERE f.id=? AND f.owner_id=? AND f.folder_id=? AND f.due=? AND s.automation=1)`;
	const args = [id, owner(e), f.folder_id, f.due];
	const results = await e.DB.batch([
		...fresh.map((x) =>
			sql(
				e,
				`INSERT OR IGNORE INTO feed_items SELECT ?,?,? WHERE ${active}`,
				id,
				x.guid.trim() || canonical(x.link),
				canonical(x.link),
				...args,
			),
		),
		sql(
			e,
			`UPDATE feeds SET seeded=?,etag=?,modified=? WHERE id=? AND owner_id=? AND ${active}`,
			partial ? partialFeed : 1,
			headers ? (headers.get("etag")?.slice(0, 256) ?? null) : f.etag,
			headers
				? (headers.get("last-modified")?.slice(0, 128) ?? null)
				: f.modified,
			id,
			owner(e),
			...args,
		),
	]);
	valid(results.at(-1)?.meta.changes);
	return {
		count,
		partial,
		changed: f.seeded !== partialFeed || fresh.length > 0,
	};
}
export async function poll(e: Env, id: number, due: number) {
	const f = await sql(
		e,
		`SELECT * FROM feeds WHERE owner_id=? AND id=? AND due=?
		AND EXISTS(SELECT 1 FROM settings WHERE owner_id=? AND automation=1)`,
		owner(e),
		id,
		due,
		owner(e),
	).first<Feed>();
	valid(f);
	const headers: Record<string, string> = {};
	if (f.etag) headers["If-None-Match"] = f.etag;
	if (f.modified) headers["If-Modified-Since"] = f.modified;
	const r = await publicFetch(
		f.url,
		e.LOCAL_ONLY ? "" : e.FETCH_ALLOWLIST,
		headers,
		fetch,
		4000,
		"feed",
	);
	if (r.status === 304) return { count: 0, partial: false, changed: false };
	valid(r.status === 200);
	return store(e, f, r.text, r.headers);
}
