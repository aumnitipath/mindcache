import { test, expect } from "@playwright/test";
import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import { signed } from "./signed";
import { app } from "../api/index";
import { drain } from "../api/jobs/queue";
import { webhook } from "../api/integrations/telegram/bot";
import { migrate, migrations } from "./db";
import type { Env } from "../api/database/db";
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
		const text = "จาก iPhone\nบรรทัดถัดไป 🍋";
		let token = "";
		await webhook(
			e,
			{
				update_id: 15,
				message: { chat, from: actor, text: "/shortcut_token" },
			},
			async (reply) => {
				token = reply.match(/mcsc_[a-f0-9]{64}/)?.[0] ?? "";
			},
		);
		const capture = await app.request(
			e.PUBLIC_BASE_URL + "/api/shortcut/save",
			{
				method: "POST",
				headers: {
					Authorization: "Bearer " + token,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ content: text, source: "ios_shortcut" }),
			},
			e,
		);
		expect(capture.status).toBe(200);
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
		const note = page.locator("article").filter({ hasText: "จาก iPhone" });
		await expect(note).toBeVisible();
		await expect(note.locator("a")).toHaveCount(0);
		await expect(note).toContainText("บรรทัดถัดไป 🍋");
		await expect(page.getByText("คู่มือ 10", { exact: true })).toBeVisible();
		await page.screenshot({ path: info.outputPath("library.png") });
		expect(await attempt(launch)).toBe(401);
		const reading = page.getByRole("region", { name: "กลับมาอ่าน" });
		await expect(reading).toHaveCount(0);
		await DB.prepare("UPDATE bookmarks SET created_at=? WHERE id IN (1,2,12)")
			.bind(Date.parse("2024-02-29T17:05:00Z"))
			.run();
		await page.getByRole("button", { name: "โหลดใหม่" }).click();
		await expect(reading.getByRole("link")).toHaveCount(2);
		await expect(reading.getByText(/1 มี.ค. 67/)).toHaveCount(3);
		const firstLink = reading.getByRole("link").first();
		const linkHeight = await firstLink.evaluate((link) => link.clientHeight);
		await reading.locator("summary").click();
		await expect(reading.getByText(text)).toBeVisible();
		// Opening the adjacent text must not turn empty space into a link.
		expect(await firstLink.evaluate((link) => link.clientHeight)).toBe(
			linkHeight,
		);
		await page.screenshot({ path: info.outputPath("rediscovery.png") });
		await reading.getByRole("button", { name: "ซ่อน" }).click();
		await expect(reading.getByRole("link")).toHaveCount(0);
		await DB.prepare(
			"UPDATE bookmarks SET summary='ค้นในสรุป' WHERE id=11",
		).run();
		const search = page.getByRole("searchbox");
		await search.fill("ในสรุป");
		await expect(reading).toHaveCount(0);
		await expect(page.getByText("ไม่พบผลการค้นหา")).toBeVisible();
		await expect(page.locator("article")).toHaveCount(0);
		const summary = page.getByRole("checkbox", { name: "ค้นในสรุปด้วย" });
		await expect(summary).not.toBeChecked();
		await summary.check();
		await expect(page.locator("article")).toHaveCount(1);
		await expect(page.getByText("คู่มือ 10", { exact: true })).toBeVisible();
		await page.screenshot({ path: info.outputPath("summary.png") });
		await search.fill("");
		await expect(summary).toHaveCount(0);
		await expect(page.locator("article")).toHaveCount(10);
		await expect(reading.getByRole("button", { name: "แสดง" })).toBeVisible();
		await reading.getByRole("button", { name: "แสดง" }).click();
		await expect(reading.getByRole("link")).toHaveCount(2);
		await page
			.locator("article")
			.filter({ has: page.getByText("คู่มือ 10", { exact: true }) })
			.getByRole("button", { name: /^แก้ไข/ })
			.click();
		await page.getByRole("dialog").getByLabel("โน้ต").fill("แก้จากแอป");
		const related = page.getByRole("region", { name: "รายการที่เกี่ยวข้อง" });
		await expect(related.getByText("แท็กเดียวกัน #อ่าน")).toHaveCount(3);
		await related.scrollIntoViewIfNeeded();
		await page.screenshot({ path: info.outputPath("related.png") });
		await expect(page.getByRole("dialog").getByLabel("โน้ต")).toHaveValue(
			"แก้จากแอป",
		);
		await page.getByRole("button", { name: "บันทึก", exact: true }).click();
		await expect(page.getByText("แก้จากแอป", { exact: true })).toBeVisible();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		).toBe(true);
		await page.getByRole("button", { name: "ถัดไป", exact: true }).click();
		await expect(page.getByText("คู่มือ 0", { exact: true })).toBeVisible();
		await expect(page.getByText("คู่มือ 1", { exact: true })).toBeVisible();
		await expect(reading).toHaveCount(0);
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
		await expect(page.getByText("คู่มือ 1", { exact: true })).toHaveCount(0);
		await page.getByRole("button", { name: "ตั้งค่า" }).first().click();
		const download = page.waitForEvent("download");
		await page.getByRole("button", { name: "ส่งออก JSON" }).click();
		const exported = await download;
		expect(exported.suggestedFilename()).toBe("mindcache.json");
		const backup = JSON.parse(await readFile(await exported.path(), "utf8"));
		expect(backup).toMatchObject({
			version: 1,
			manifest: { parts: 2, items: 12 },
			items: expect.arrayContaining([
				expect.objectContaining({
					original_content: text,
					capture_source: "ios_shortcut",
				}),
				expect.objectContaining({
					title: "example.com",
					original_url: "https://example.com/10",
					note: "แก้จากแอป",
					tags: ["อ่าน"],
				}),
			]),
		});
		expect(backup.items).toHaveLength(12);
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
		).toBe(13);
		expect(await DB.prepare("SELECT count(*) n FROM ai_usage").first("n")).toBe(
			0,
		);
		const items = Array.from({ length: 10 }, (_, n) => ({
			original_url: "",
			title: "ข้อความ " + n,
			note: "ก".repeat(1500),
			original_content: "ก".repeat(4095) + n,
			capture_source: "ios_shortcut",
			path: ["Inbox"],
			tags: [],
			created_at: Date.now(),
			deleted_at: null,
			favorite: 0,
			is_read: 0,
		}));
		await page.locator("input[type=file]").setInputFiles({
			name: "long-notes.json",
			mimeType: "application/json",
			buffer: Buffer.from(JSON.stringify({ version: 1, items })),
		});
		await page
			.getByRole("button", { name: "ยืนยันนำเข้า" })
			.click({ timeout: 5000 });
		await expect(page.getByText(/นำเข้าสำเร็จ/)).toBeVisible();
		expect(
			await DB.prepare("SELECT count(*) n FROM bookmarks").first("n"),
		).toBe(23);
		const add = page.getByRole("button", { name: "เพิ่มลิงก์", exact: true });
		await add.click();
		const insert = page.getByRole("dialog", { name: "เพิ่มลิงก์" });
		await insert
			.getByLabel("ลิงก์", { exact: true })
			.fill("https://example.test/phase-c");
		await insert.getByLabel("ชื่อ (ไม่บังคับ)").fill("คู่มือเพิ่มเติม");
		await insert.getByRole("button", { name: "บันทึกลิงก์" }).click();
		await expect(
			page.getByRole("status").filter({ hasText: "บันทึกลิงก์แล้ว" }),
		).toBeVisible();
		expect(
			await DB.prepare(
				"SELECT title,version,deleted_at FROM bookmarks WHERE original_url=?",
			)
				.bind("https://example.test/phase-c")
				.first(),
		).toMatchObject({ title: "คู่มือเพิ่มเติม", version: 1, deleted_at: null });
		await add.click();
		await insert
			.getByLabel("ลิงก์", { exact: true })
			.fill("https://example.test/phase-c");
		await insert.getByLabel("ชื่อ (ไม่บังคับ)").fill("ห้ามทับชื่อเดิม");
		await insert.getByRole("button", { name: "บันทึกลิงก์" }).click();
		await expect(insert.getByRole("alert")).toContainText("ลิงก์นี้มีอยู่แล้ว");
		expect(
			await DB.prepare(
				"SELECT title,version FROM bookmarks WHERE original_url=?",
			)
				.bind("https://example.test/phase-c")
				.first(),
		).toMatchObject({ title: "คู่มือเพิ่มเติม", version: 1 });
		await insert.getByRole("button", { name: "ปิด" }).click();
		const quickUrl = "https://example.test/quick";
		const writes: string[] = [];
		page.on("request", (req) => {
			if (req.method() === "POST") writes.push(new URL(req.url()).pathname);
		});
		await add.click();
		const link = insert.getByLabel("ลิงก์", { exact: true });
		const submit = insert.getByRole("button", { name: "บันทึกลิงก์" });
		await link.fill("https://user@example.org/");
		await submit.click();
		await expect(insert.getByRole("alert")).toHaveText(
			"กรอกลิงก์ http:// หรือ https:// ที่ถูกต้อง",
		);
		expect(writes).toEqual([]);
		await link.fill(quickUrl);
		await submit.click();
		await expect(insert).toBeHidden();
		expect(writes).toEqual(["/api/bookmarks"]);
		await add.click();
		await link.fill(quickUrl + "?utm_source=test");
		await submit.click();
		await expect(insert.getByRole("alert")).toHaveText("ลิงก์นี้มีอยู่แล้วในคลัง");
		await DB.prepare(
			"UPDATE bookmarks SET deleted_at=1,version=version+1 WHERE original_url=?",
		)
			.bind(quickUrl)
			.run();
		await submit.click();
		await expect(insert.getByRole("alert")).toHaveText(
			"ลิงก์นี้อยู่ในถังขยะ กู้คืนได้จากถังขยะ",
		);
		await expect(link).toHaveValue(quickUrl + "?utm_source=test");
		expect(writes).toEqual(Array(3).fill("/api/bookmarks"));
		await insert.getByRole("button", { name: "ปิด" }).click();
		await page.context().clearCookies();
		await page.reload();
		await expect(page.getByText("เปิด MindCache จาก Telegram")).toBeVisible();
	} finally {
		await mf.dispose();
	}
});
