import { related } from "./modules/bookmarks/related";
import { exportPage } from "./modules/bookmarks/export";
import { bulk } from "./modules/bookmarks/bulk";
import { api } from "./middleware/session";
export { api };
import { aiReport } from "./modules/ai/ai";
import { backup } from "./modules/bookmarks/backup";
import { captureBookmark, edit, merge } from "./modules/bookmarks/writes";
import { folders, addFolder, reparent } from "./modules/folders/tree";
import {
	get,
	list,
	listPage,
	rediscover,
	stats,
	tags,
} from "./modules/bookmarks/queries";
import { hash, owner, sql, all } from "./database/db";
import { Invalid, positive, valid } from "../shared/validation";
import { limited } from "./fetch";
async function body(r: Request, decoder?: TextDecoder) {
	try {
		const input = JSON.parse(await limited(r.body, 131072, decoder));
		valid(input && typeof input === "object");
		return input;
	} catch {
		throw new Invalid();
	}
}
api.delete("/session", async (c) => {
	await sql(
		c.env,
		"UPDATE sessions SET bearer=NULL,proof=NULL WHERE bearer=?",
		c.get("session").digest,
	).run();
	c.header(
		"Set-Cookie",
		"__Host-mc=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0",
	);
	return c.json({ ok: true });
});
api.get("/bookmarks", async (c) => {
	const { q, view, folder, tag, page, paged, cursor, summary, rediscovery } =
		c.req.query();
	valid(
		rediscovery === undefined || rediscovery === "0" || rediscovery === "1",
	);
	valid(summary === undefined || summary === "0" || summary === "1");
	const filters = {
		q,
		summary: summary === "1",
		view,
		folder: folder ? positive(Number(folder)) : undefined,
		tag,
	};
	if (paged === "1") {
		const result = await listPage(c.env, { ...filters, cursor });
		if (
			rediscovery === "1" &&
			(!view || view === "library") &&
			!cursor &&
			!q?.trim() &&
			!tag &&
			!folder &&
			result.items.length
		) {
			// Optional suggestions must not prevent access to the library.
			const items = await rediscover(c.env).catch(() => []);
			return c.json({ ...result, rediscovery: items });
		}
		return c.json(result);
	}
	return c.json(
		await list(c.env, { ...filters, page: positive(Number(page ?? 1)) }),
	);
});
api.get("/bookmarks/:id/related", async (c) =>
	c.json(await related(c.env, Number(c.req.param("id")))),
);
api.post("/bookmarks", async (c) => {
	const result = await captureBookmark(
		c.env,
		await body(c.req.raw, new TextDecoder("utf-8", { fatal: true })),
		c.get("session").digest,
	);
	if (!result) return c.body(null, 401);
	return c.json(result, result.status === "added" ? 201 : 200);
});
api.post("/bookmarks/bulk", async (c) => {
	const { items, patch } = await body(c.req.raw);
	return c.json(await bulk(c.env, items, patch));
});
api.patch("/bookmarks/:id", async (c) => {
	const { version, patch } = await body(c.req.raw);
	return c.json(
		await edit(c.env, { id: Number(c.req.param("id")), version }, patch),
	);
});
api.post("/bookmarks/:id/open", async (c) => {
	const b = await get(c.env, Number(c.req.param("id")));
	valid(!b.deleted_at && b.original_url);
	await sql(
		c.env,
		"INSERT INTO opens(owner_id,bookmark_id,opened) VALUES(?,?,?)",
		owner(c.env),
		b.id,
		Date.now(),
	).run();
	return c.json({ ok: true });
});
api.get("/folders", async (c) => c.json(await folders(c.env)));
api.post("/folders", async (c) => {
	const e = c.env,
		{ name, parent_id } = await body(c.req.raw);
	await addFolder(e, name, parent_id);
	return c.json({ ok: true });
});
api.patch("/folders/:id", async (c) => {
	const e = c.env,
		{ version, parent_id } = await body(c.req.raw),
		id = positive(Number(c.req.param("id"))),
		parent = parent_id === null ? null : positive(parent_id);
	await reparent(e, id, parent, version);
	return c.json({ ok: true });
});
api.get("/tags", async (c) => c.json(await tags(c.env)));
api.get("/stats", async (c) => {
	const e = c.env,
		o = owner(e),
		start =
			Math.floor((Date.now() + 25200000) / 86400000) * 86400000 -
			25200000 -
			29 * 86400000;
	return c.json({
		...(await stats(e)),
		trend: await all(
			e,
			"SELECT date(created_at/1000,'unixepoch','+7 hours') day,count(*) n FROM bookmarks WHERE owner_id=? AND deleted_at IS NULL AND created_at>=? GROUP BY day ORDER BY day",
			o,
			start,
		),
		top: await all(
			e,
			"SELECT name,count(*) n FROM bookmarks b JOIN folders f ON f.id=b.folder_id WHERE b.owner_id=? AND b.deleted_at IS NULL GROUP BY f.id ORDER BY n DESC LIMIT 5",
			o,
		),
		opens: await sql(
			e,
			"SELECT count(*) n FROM opens WHERE owner_id=? AND opened>=?",
			o,
			start,
		).first("n"),
	});
});
api.post("/import", async (c) => {
	const { items, commit, version } = await body(c.req.raw),
		e = c.env;
	valid(version === 1 && typeof commit === "boolean");
	const digest = await hash(JSON.stringify(items));
	const { expires } = c.get("session");
	if (Date.now() >= expires) return c.body(null, 401);
	if (commit)
		valid(
			await sql(
				e,
				"SELECT 1 FROM previews WHERE digest=? AND owner_id=? AND expires>?",
				digest,
				owner(e),
				Date.now(),
			).first(),
		);
	const added = await merge(e, items, commit);
	if (!commit) {
		// Leave half the remaining session for another preview and confirmation.
		const now = Date.now();
		if (now >= expires) return c.body(null, 401);
		await sql(
			e,
			"INSERT OR REPLACE INTO previews VALUES(?,?,?)",
			owner(e),
			digest,
			now + Math.floor((expires - now) / 2),
		).run();
	}
	return c.json({ added });
});
api.get("/export", async (c) => {
	const { part, run, after } = c.req.query();
	if (part === undefined && run === undefined)
		return c.json(await backup(c.env, Number(after) || undefined));
	valid(after === undefined);
	try {
		return c.json(await exportPage(c.env, run, positive(Number(part))));
	} catch (err) {
		if (err instanceof Invalid)
			return c.json({ error: "ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่" }, 409);
		throw err;
	}
});
api.get("/settings", async (c) => c.json(await aiReport(c.env, "status")));
api.patch("/settings", async (c) => {
	valid((await body(c.req.raw)).ai === "off");
	return c.json(await aiReport(c.env, "off"));
});
