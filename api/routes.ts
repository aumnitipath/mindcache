import { Hono } from "hono";
import { aiCommand } from "./ai";
import { authorize, login } from "./auth";
import {
	backup,
	edit,
	folders,
	get,
	list,
	merge,
	stats,
	tags,
} from "./bookmarks";
import { type Env, hash, owner, sql, all } from "./db";
import { Invalid, positive, str, valid } from "../shared/validation";
import { limited } from "./fetch";
export function configured(e: Env) {
	return !!(
		e.TELEGRAM_BOT_TOKEN &&
		e.WEBHOOK_SECRET &&
		/^[1-9]\d+$/.test(e.OWNER_TELEGRAM_ID)
	);
}
export const api = new Hono<{ Bindings: Env; Variables: { digest: string } }>();
api.use("*", async (c, next) => {
	c.header("Cache-Control", "no-store");
	c.header("X-Content-Type-Options", "nosniff");
	const origin = c.req.header("Origin"),
		expected = c.env.PUBLIC_BASE_URL;
	if (!configured(c.env)) return c.body(null, 401);
	if (
		!expected?.startsWith("https://") ||
		new URL(c.req.url).origin !== expected ||
		(origin && origin !== expected) ||
		(c.req.method !== "GET" && !origin) ||
		c.req.header("Sec-Fetch-Site") === "cross-site"
	)
		return c.body(null, 403);
	if (
		c.req.method === "POST" &&
		["/api/session", "/api/session/reload"].includes(c.req.path)
	) {
		try {
			const proof = c.req.path.endsWith("/reload")
				? (c.req
						.header("cookie")
						?.match(/(?:^|; )__Host-mc=([\da-f-]+)/)?.[1] ?? "")
				: undefined;
			const data = await login(
				c.env,
				await limited(c.req.raw.body, 8192),
				proof,
			);
			c.header(
				"Set-Cookie",
				"__Host-mc=" +
					data.cookie +
					"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=1800",
			);
			return c.json({ token: data.token });
		} catch {
			return c.body(null, 401);
		}
	}
	const digest = await authorize(c.env, c.req.header("Authorization") ?? "");
	if (!digest) return c.body(null, 401);
	c.set("digest", digest);
	await next();
});
async function body(r: Request) {
	try {
		const input = JSON.parse(await limited(r.body, 131072));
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
		c.get("digest"),
	).run();
	c.header(
		"Set-Cookie",
		"__Host-mc=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0",
	);
	return c.json({ ok: true });
});
api.get("/bookmarks", async (c) => {
	const { q, view, folder, tag, page } = c.req.query();
	return c.json(
		await list(c.env, {
			q,
			view,
			folder: folder ? positive(Number(folder)) : undefined,
			tag,
			page: positive(Number(page ?? 1)),
		}),
	);
});
api.patch("/bookmarks/:id", async (c) => {
	const { version, patch } = await body(c.req.raw);
	return c.json(
		await edit(c.env, { id: Number(c.req.param("id")), version }, patch),
	);
});
api.post("/bookmarks/:id/open", async (c) => {
	const b = await get(c.env, Number(c.req.param("id")));
	valid(!b.deleted_at);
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
	const label = str(name, 80);
	valid(label);
	const parent = parent_id == null ? null : positive(parent_id);
	const result = await sql(
		e,
		`WITH RECURSIVE path(id,parent_id) AS (
SELECT id,parent_id FROM folders WHERE owner_id=? AND id=? UNION SELECT f.id,f.parent_id FROM folders f JOIN path p ON p.parent_id=f.id)
INSERT OR IGNORE INTO folders(owner_id,name,parent_id) SELECT ?,?,? WHERE ? IS NULL OR (SELECT count(*) FROM path) BETWEEN 1 AND 11`,
		owner(e),
		parent,
		owner(e),
		label,
		parent,
		parent,
	).run();
	valid(result.meta.changes);
	return c.json({ ok: true });
});
api.patch("/folders/:id", async (c) => {
	const e = c.env,
		{ version, parent_id } = await body(c.req.raw),
		id = positive(Number(c.req.param("id"))),
		parent = parent_id === null ? null : positive(parent_id);
	const result = await sql(
		e,
		`WITH RECURSIVE children(id,depth) AS (
SELECT ?,1 UNION ALL SELECT f.id,depth+1 FROM folders f JOIN children d ON f.parent_id=d.id),
path(id,parent_id) AS (SELECT id,parent_id FROM folders WHERE owner_id=? AND id=? UNION SELECT f.id,f.parent_id FROM folders f JOIN path p ON p.parent_id=f.id)
UPDATE OR IGNORE folders SET parent_id=?,version=version+1 WHERE owner_id=? AND id=? AND version=?
AND (? IS NULL OR (EXISTS(SELECT 1 FROM path) AND ? NOT IN (SELECT id FROM children)))
AND (SELECT count(*) FROM path)+(SELECT max(depth) FROM children)<=12`,
		id,
		owner(e),
		parent,
		parent,
		owner(e),
		id,
		positive(version),
		parent,
		parent,
	).run();
	valid(result.meta.changes);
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
	if (!commit)
		await sql(
			e,
			"INSERT OR REPLACE INTO previews VALUES(?,?,?)",
			owner(e),
			digest,
			Date.now() + 1800000,
		).run();
	return c.json({ added });
});
api.get("/export", async (c) =>
	c.json(await backup(c.env, Number(c.req.query("after")) || undefined)),
);
api.get("/settings", async (c) =>
	c.json({ ai: await aiCommand(c.env, "status") }),
);
api.patch("/settings", async (c) => {
	valid((await body(c.req.raw)).ai === "off");
	return c.json({ ai: await aiCommand(c.env, "off") });
});
