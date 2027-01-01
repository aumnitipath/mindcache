import { Hono } from "hono";
import { type Env, configured } from "../database/db";
import { authorize, login } from "./auth";
import { limited } from "../fetch";
export const api = new Hono<{
	Bindings: Env;
	Variables: { session: { digest: string; expires: number } };
}>();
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
	const session = await authorize(c.env, c.req.header("Authorization") ?? "");
	if (!session) return c.body(null, 401);
	c.set("session", session);
	await next();
});
