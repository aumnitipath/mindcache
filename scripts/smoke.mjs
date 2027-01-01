import assert from "node:assert/strict";
export function baseUrl(base) {
	const u = new URL(base);
	assert(
		u.origin === base &&
			(u.protocol === "https:" ||
				(u.hostname === "127.0.0.1" && u.protocol === "http:")),
	);
	return base;
}
export async function health(base, send = fetch) {
	baseUrl(base);
	const get = (path) =>
		send(base + path, { redirect: "error", signal: AbortSignal.timeout(8000) });
	const response = await get("/healthz");
	assert(response.ok && (await response.json()).ok === true);
	const page = await get("/app/");
	assert(page.ok && (await page.text()).includes("<title>MindCache</title>"));
}
export async function smoke(base, send = fetch) {
	await health(base, send);
	for (const path of ["/api/bookmarks", "/telegram/webhook"]) {
		const r = await send(base + path, {
			method: path.startsWith("/api") ? "GET" : "POST",
			redirect: "error",
			signal: AbortSignal.timeout(8000),
		});
		assert([401, 403].includes(r.status));
	}
}
if (import.meta.main) {
	try {
		await smoke(process.argv.at(-1));
		console.log("ผ่าน health, Mini App, การปฏิเสธ API และ webhook");
	} catch {
		console.error("ตรวจไม่ผ่าน ตรวจ base URL, assets และสิทธิ์อีกครั้ง");
		process.exitCode = 1;
	}
}
