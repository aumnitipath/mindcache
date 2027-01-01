import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./db";
import { signed } from "./signed";
import { app } from "../api/index";
import { webhook } from "../api/integrations/telegram/bot";
import { sql } from "../api/database/db";
test("session, replay, origin, ownership, revoke, edit and cycle", async () => {
	const e = await fixture();
	const api = (
		path: string,
		method = "GET",
		body?: unknown,
		token = "",
		origin = e.PUBLIC_BASE_URL,
		cookie = "",
	) =>
		app.request(
			e.PUBLIC_BASE_URL + "/api/" + path,
			{
				method,
				body: typeof body === "string" ? body : JSON.stringify(body),
				headers: { origin, cookie, authorization: "Bearer " + token },
			},
			e,
		);
	for (const bad of [
		signed(2),
		signed(123, -310),
		signed(123, 30),
		signed(123, 0, "other"),
	])
		assert.equal((await api("session", "POST", bad)).status, 401);
	const init = signed();
	const login = await api("session", "POST", init);
	assert.equal(login.status, 200);
	const { token } = (await login.json()) as { token: string };
	assert.equal((await api("session", "POST", init)).status, 401);
	assert.equal(
		(await api("bookmarks", "GET", undefined, token, "https://evil.com"))
			.status,
		403,
	);
	const cookie = login.headers.get("set-cookie")?.split(";")[0];
	assert.ok(cookie);
	const reload = await api(
		"session/reload",
		"POST",
		init,
		"",
		e.PUBLIC_BASE_URL,
		cookie,
	);
	assert.equal(reload.status, 200);
	const next = ((await reload.json()) as { token: string }).token;
	assert.equal((await api("bookmarks", "GET", undefined, token)).status, 401);
	await webhook(
		e,
		{
			update_id: 1,
			message: {
				from: { id: 123 },
				chat: { type: "private", id: 123 },
				text: "https://good.com ทดสอบ",
			},
		},
		async () => {},
	);
	const res = await api("bookmarks", "GET", undefined, next);
	assert.equal(res.headers.get("cache-control"), "no-store");
	assert.match(await res.text(), /ทดสอบ/);
	for (const status of [200, 409])
		assert.equal(
			(
				await api(
					"bookmarks/1",
					"PATCH",
					{ version: 1, patch: { note: "แก้" } },
					next,
				)
			).status,
			status,
		);
	await api("folders", "POST", { parent_id: 1, name: "child" }, next);
	assert.equal(
		(await api("folders/1", "PATCH", { version: 1, parent_id: 2 }, next))
			.status,
		409,
	);
	await api("session", "DELETE", undefined, next);
	assert.equal((await api("settings", "GET", undefined, next)).status, 401);
	assert.equal(await sql(e, "SELECT count(*) n FROM ai_usage").first("n"), 0);
});
