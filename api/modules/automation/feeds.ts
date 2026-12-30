import { SaxesParser } from "saxes";
import { type Env, owner, sql } from "../../database/db";
import { valid } from "../../../shared/validation";
import { merge } from "../bookmarks/writes";
import type { Item } from "../../../shared/bookmarks";
import { canonical, url } from "../../../shared/url";
import { publicFetch } from "../../fetch";
type Entry = { guid: string; title: string; link: string };
export function feedItems(xml: string) {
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
		field = node.name.split(":").at(-1) ?? "";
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
		if (["entry", "item"].includes(node.name) && item) {
			item.link = item.link.trim();
			try {
				canonical(item.link);
				if (entries.length < 20) entries.push(item);
			} catch {}
			item = undefined;
		}
	});
	parser.write(xml).close();
	valid(["feed", "rss", "RDF"].includes(root));
	return entries;
}
type Feed = {
	id: number;
	folder_id: number;
	seeded: number;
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
	const entries = feedItems(xml);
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
			count += await merge(e, items.slice(i, i + 10), true, f.folder_id);
	}
	await e.DB.batch([
		...fresh.map((x) =>
			sql(
				e,
				"INSERT OR IGNORE INTO feed_items VALUES(?,?,?)",
				id,
				x.guid.trim() || canonical(x.link),
				canonical(x.link),
			),
		),
		sql(e, "UPDATE feeds SET seeded=1 WHERE id=? AND owner_id=?", id, owner(e)),
	]);
	return count;
}
export async function poll(e: Env, id: number) {
	const f = await feed(e, id);
	if (!f) return 0;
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
	if (r.status === 304) return 0;
	valid(r.status === 200);
	const count = await ingest(e, id, r.text);
	await sql(
		e,
		"UPDATE feeds SET etag=?,modified=? WHERE id=? AND owner_id=?",
		r.headers.get("etag")?.slice(0, 256) ?? null,
		r.headers.get("last-modified")?.slice(0, 128) ?? null,
		id,
		owner(e),
	).run();
	return count;
}
