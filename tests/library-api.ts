import { fixture } from "./db";
import { signed } from "./signed";
import { app } from "../api/index";
import { save } from "../api/modules/bookmarks/writes";

export async function library(count = 0) {
	const e = await fixture(),
		origin = e.PUBLIC_BASE_URL;
	const login = await app.request(
		origin + "/api/session",
		{ method: "POST", headers: { origin }, body: signed() },
		e,
	);
	const { token } = (await login.json()) as { token: string };
	const request = (
		path: string,
		body?: unknown,
		method = body ? "POST" : "GET",
	) =>
		app.request(
			origin + "/api/" + path,
			{
				method,
				body: JSON.stringify(body),
				headers: { origin, authorization: "Bearer " + token },
			},
			e,
		);
	const add = (n: number) =>
		save(e, n, {
			urls: ["https://example.org/" + n],
			tags: ["ไทย"],
			note: "เก่า",
			skipped: 0,
		});
	for (let i = 1; i <= count; i++) await add(i);
	return { e, request, add };
}
