import { prepareTelegram, tg } from "./telegram";

let token = "";
let prepared = false;
export async function start() {
	if (!tg?.initData) return false;
	if (!prepared) {
		prepareTelegram(tg);
		prepared = true;
	}
	for (const path of ["session", "session/reload"]) {
		const r = await fetch("/api/" + path, {
			method: "POST",
			body: tg.initData,
		});
		if (r.status === 429 || r.status >= 500) throw Error("Session unavailable");
		if (r.ok) {
			token = ((await r.json()) as { token: string }).token;
			return true;
		}
	}
	return false;
}
export class Conflict extends Error {}

export async function api<T>(
	path: string,
	method = "GET",
	data?: unknown,
	signal?: AbortSignal,
): Promise<T> {
	const r = await fetch("/api/" + path, {
		method,
		headers: {
			Authorization: "Bearer " + token,
			"Content-Type": "application/json",
		},
		body: JSON.stringify(data),
		cache: "no-store",
		signal,
	});
	if (r.status === 401 && token) {
		token = "";
		window.dispatchEvent(new Event("session-expired"));
	}
	if (r.status === 409)
		throw new Conflict("รายการเปลี่ยนไปหรือข้อมูลไม่ถูกต้อง โหลดใหม่อีกครั้ง");
	if (!r.ok) throw Error("ทำรายการไม่สำเร็จ กรุณาลองใหม่");
	return r.json();
}

export async function signOut() {
	await api("session", "DELETE");
	token = "";
	window.dispatchEvent(new Event("logout"));
}
