import { test, expect } from "@playwright/test";
import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import { signed } from "./signed";
import { app } from "../api/index";
import { drain } from "../api/jobs";
import { webhook } from "../api/bot";
import { migrate, migrations } from "./db";
import type { Env } from "../api/db";
test("direct browser, Telegram session, bot changes, pagination, import and reload", async ({
	page,
}, info) => {
	const mf = new Miniflare({
		modules: true,
		script: "export default {}",
		d1Databases: ["DB"],
	});
	try {
		const DB = (await mf.getD1Database("DB")) as unknown as D1Database;
		await migrate(DB, migrations);
		const e = {
			DB,
			OWNER_TELEGRAM_ID: "123",
			TELEGRAM_BOT_TOKEN: "fixture",
			WEBHOOK_SECRET: "fake",
			PUBLIC_BASE_URL: "https://test.example",
			AI_PROVIDER: "none",
		} as Env;
		const actor = { id: 123 },
			chat = { id: 123, type: "private" };
		for (let i = 0; i < 11; i++)
			await webhook(
				e,
				{
					update_id: i,
					message: {
						chat,
						from: actor,
						text: "https://example.com/" + i + " คู่มือ " + i + " #อ่าน",
					},
				},
				async () => {},
			);
		let tracking = false;
		await page.route("**/*", async (route) => {
			const req = route.request(),
				u = new URL(req.url());
			if (u.hostname === "tracking.com") tracking = true;
			if (u.hostname !== "test.example") return route.abort();
			if (u.pathname.startsWith("/api/")) {
				const res = await app.request(
					u.href,
					{
						method: req.method(),
						body: req.postData() ?? undefined,
						headers: await req.allHeaders(),
					},
					e,
				);
				return route.fulfill({
					status: res.status,
					headers: Object.fromEntries(res.headers),
					body: await res.text(),
				});
			}
			if (!u.pathname.startsWith("/app/")) return route.abort();
			const path =
				"dist" + (u.pathname === "/app/" ? "/app/index.html" : u.pathname);
			return route.fulfill({
				body: await readFile(path),
				contentType: path.endsWith(".js")
					? "text/javascript"
					: path.endsWith(".css")
						? "text/css"
						: "text/html",
			});
		});
		await page.goto("/app/");
		await expect(page.getByText("เปิด MindCache จาก Telegram")).toBeVisible();
		const attempt = (raw: string) =>
			page.evaluate(
				async (body) =>
					(await fetch("/api/session", { method: "POST", body })).status,
				raw,
			);
		for (const bad of [
			signed(456),
			signed(123, -360),
			signed(123, 60),
			signed(123, 0, "wrong"),
		]) {
			expect(await attempt(bad)).toBe(401);
		}
		const launch = signed();
		await page.addInitScript(
			(initData) =>
				Object.assign(window, {
					Telegram: {
						WebApp: { initData, ready() {}, expand() {}, colorScheme: "light" },
					},
				}),
			launch,
		);
		await page.reload();
		await expect(page.getByText("คู่มือ 10", { exact: true })).toBeVisible();
		await page.screenshot({ path: info.outputPath("library.png") });
		expect(await attempt(launch)).toBe(401);
		await page.getByText("คู่มือ 10", { exact: true }).click();
		await page.getByRole("dialog").getByLabel("โน้ต").fill("แก้จากแอป");
		await page.getByRole("button", { name: "บันทึก", exact: true }).click();
		await expect(page.getByText("แก้จากแอป", { exact: true })).toBeVisible();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBe(true);
		await page.getByRole("button", { name: "ถัดไป" }).click();
		await expect(page.getByText("คู่มือ 0", { exact: true })).toBeVisible();
		await webhook(
			e,
			{
				update_id: 30,
				callback_query: {
					id: "x",
					data: "fav:1:1",
					from: actor,
					message: { chat },
				},
			},
			async () => {},
		);
		await page.reload();
		await page
			.getByRole("button", { name: "โปรด", exact: true })
			.first()
			.click();
		await expect(page.getByText("คู่มือ 0", { exact: true })).toBeVisible();
		await page.getByRole("button", { name: "ตั้งค่า" }).first().click();
		await page.locator("input[type=file]").setInputFiles({
			name: "bookmarks.html",
			mimeType: "text/html",
			buffer: Buffer.from(
				'<DL><DT><A HREF="https://good.com">ลิงก์นำเข้า</A><script>alert(1)</script><img src="https://tracking.com"></DL>',
			),
		});
		await page.getByRole("button", { name: "ยืนยันนำเข้า" }).click();
		await expect(page.getByText(/นำเข้าสำเร็จ/)).toBeVisible();
		expect(tracking).toBe(false);
		// Round trip a real bot export from the fixture into the Mini App.
		await webhook(
			e,
			{ update_id: 31, message: { chat, from: actor, text: "/export" } },
			async () => {},
		);
		const documents: string[] = [];
		await drain(
			e,
			async (data, _keys, _callback, file) => {
				if (file?.endsWith(".json")) documents.push(data);
			},
			Date.now() + 10000,
			24,
		);
		expect(documents.length).toBe(2);
		await DB.prepare("DELETE FROM bookmarks").run();
		for (const data of documents) {
			await page.locator("input[type=file]").setInputFiles({
				name: "mindcache.json",
				mimeType: "application/json",
				buffer: Buffer.from(data),
			});
			await page.getByRole("button", { name: "ยืนยันนำเข้า" }).click();
			await expect(page.getByText(/นำเข้าสำเร็จ/)).toBeVisible();
		}
		expect(
			await DB.prepare("SELECT count(*) n FROM bookmarks").first("n"),
		).toBe(12);
		expect(await DB.prepare("SELECT count(*) n FROM ai_usage").first("n")).toBe(
			0,
		);
		await page.context().clearCookies();
		await page.reload();
		await expect(page.getByText("เปิด MindCache จาก Telegram")).toBeVisible();
	} finally {
		await mf.dispose();
	}
});
