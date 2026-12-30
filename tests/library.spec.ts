import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import type { Folder, Patch, Row } from "../shared/bookmarks";

const now = new Date("2026-05-18T03:00:00.000Z");
const folders: Folder[] = [
	{ id: 1, name: "Inbox", parent_id: null, version: 1 },
	{ id: 2, name: "บทความ", parent_id: null, version: 1 },
];
const bookmarks: Row[] = Array.from({ length: 11 }, (_, index) => ({
	id: index + 1,
	source: "rule",
	title: index === 0 ? "บันทึกข้อความจาก iPhone" : `คู่มือที่เก็บไว้อ่าน ${index}`,
	original_url: index === 0 ? "" : `https://example.test/guide/${index}`,
	original_content: index === 0 ? "ข้อความสมมติสำหรับทดสอบ\nบรรทัดถัดไป" : null,
	capture_source: index === 0 ? "ios_shortcut" : null,
	folder: "Inbox",
	folder_id: 1,
	note: index === 1 ? "กลับมาอ่านตอนมีเวลา" : "",
	tags: ["อ่าน", "คู่มือ"],
	favorite: index === 1 ? 1 : 0,
	is_read: 0,
	version: 1,
	deleted_at: null,
	created_at: now.valueOf() - index * 86_400_000,
	summary: null,
}));

test("library layout, theme, search, keyboard, bulk actions, drag and session", async ({
	page,
}, info) => {
	const rows = structuredClone(bookmarks);
	const startup: string[] = [];
	const unexpected: string[] = [];
	const patches: { id: number; version: number; patch: Patch }[] = [];
	const opens: number[] = [];
	let expired = false;
	await page.clock.setFixedTime(now);
	await page.addInitScript(() => {
		const events = new Map<string, () => void>();
		const opened: string[] = [];
		const webApp = {
			initData: "fixture-init-data",
			ready() {},
			expand() {},
			colorScheme: "light",
			onEvent: (name: string, handler: () => void) => events.set(name, handler),
			openLink: (url: string) => opened.push(url),
		};
		Object.assign(window, { Telegram: { WebApp: webApp } });
		window.addEventListener("messagetheme", () => {
			webApp.colorScheme = "dark";
			events.get("themeChanged")?.();
		});
		window.addEventListener("messageopened", () => {
			document.documentElement.dataset.opened = opened.join(" ");
		});
	});
	page.on("request", (request) => {
		const url = new URL(request.url());
		const path = url.pathname.startsWith("/app/assets/")
			? request.resourceType()
			: url.pathname;
		startup.push(`${request.method()} ${path}`);
	});
	await page.route("**/*", async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const method = request.method();
		const path = url.pathname;
		if (url.hostname === "telegram.org" && path === "/js/telegram-web-app.js")
			return route.fulfill({ contentType: "text/javascript", body: "" });
		if (url.hostname === "test.example") {
			if (path === "/app/" || /^\/app\/assets\/[\w-]+\.(js|css)$/.test(path)) {
				return route.fulfill({
					body: await readFile(
						"dist" + (path === "/app/" ? "/app/index.html" : path),
					),
					contentType: path.endsWith(".js")
						? "text/javascript"
						: path.endsWith(".css")
							? "text/css"
							: "text/html",
				});
			}
			if (method === "POST" && path === "/api/session")
				return route.fulfill({ status: 401, json: {} });
			if (method === "POST" && path === "/api/session/reload")
				return route.fulfill({ json: { token: "fixture-bearer" } });
			if (path.startsWith("/api/")) {
				expect(request.headers().authorization).toBe("Bearer fixture-bearer");
				if (expired) return route.fulfill({ status: 401, json: {} });
			}
			if (method === "GET" && path === "/api/folders")
				return route.fulfill({ json: folders });
			if (method === "GET" && path === "/api/tags")
				return route.fulfill({ json: [{ name: "อ่าน" }, { name: "คู่มือ" }] });
			if (method === "GET" && path === "/api/stats")
				return route.fulfill({
					json: {
						total: rows.length,
						unread: 11,
						favorites: 1,
						opens: 0,
						trend: [],
						top: [],
					},
				});
			if (method === "GET" && path === "/api/bookmarks") {
				const offset = (Number(url.searchParams.get("page")) - 1) * 10;
				const query = url.searchParams.get("q") ?? "";
				const folder = url.searchParams.get("folder");
				return route.fulfill({
					json: rows
						.filter(
							(row) =>
								row.title.includes(query) &&
								(!folder || row.folder_id === Number(folder)),
						)
						.slice(offset, offset + 10),
				});
			}
			const bookmark = /^\/api\/bookmarks\/(\d+)(\/open)?$/.exec(path);
			const row = rows.find((entry) => entry.id === Number(bookmark?.[1]));
			if (row && method === "POST" && bookmark?.[2]) {
				opens.push(row.id);
				return route.fulfill({ json: { ok: true } });
			}
			if (row && method === "PATCH" && !bookmark?.[2]) {
				const data = request.postDataJSON() as {
					version: number;
					patch: Patch;
				};
				expect(data.version).toBe(row.version);
				patches.push({ id: row.id, ...data });
				Object.assign(row, data.patch, { version: row.version + 1 });
				row.folder =
					folders.find((entry) => entry.id === row.folder_id)?.name ?? "";
				return route.fulfill({ json: row });
			}
		}
		unexpected.push(`${method} ${url.href}`);
		return route.abort();
	});

	await page.goto("/app/");
	await expect(page.locator("article")).toHaveCount(10);
	await expect(page.getByRole("heading", { name: "คลังทั้งหมด" })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "คลังทั้งหมด 11", includeHidden: true }),
	).toHaveCount(1);
	const startupRequests = [...startup].sort();
	expect(startupRequests).toEqual([
		"GET /api/bookmarks",
		"GET /api/folders",
		"GET /api/stats",
		"GET /api/tags",
		"GET /app/",
		"GET /js/telegram-web-app.js",
		"GET script",
		"GET stylesheet",
		"POST /api/session",
		"POST /api/session/reload",
	]);
	await info.attach("startup-requests", {
		body: JSON.stringify(startupRequests, null, 2),
		contentType: "application/json",
	});
	await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
	await page.screenshot({
		path: info.outputPath("library-light.png"),
		animations: "disabled",
	});
	await page.evaluate(() => window.dispatchEvent(new Event("messagetheme")));
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
	await page.screenshot({
		path: info.outputPath("library-dark.png"),
		animations: "disabled",
	});

	await page.keyboard.press("/");
	const search = page.getByRole("searchbox", { name: "ค้นหา" });
	await expect(search).toBeFocused();
	await search.fill("ไม่พบ");
	await expect(page.getByText("ไม่พบผลการค้นหา")).toBeVisible();
	await search.fill("คู่มือที่เก็บไว้อ่าน 10");
	await expect(page.locator("article")).toHaveCount(1);
	await expect(page.locator("article")).toContainText("คู่มือที่เก็บไว้อ่าน 10");
	await search.fill("");
	await expect(page.locator("article")).toHaveCount(10);
	await page.getByRole("button", { name: "ถัดไป", exact: true }).click();
	await expect(page.locator("article")).toHaveCount(1);
	await page.getByRole("button", { name: "ก่อนหน้า", exact: true }).click();
	await expect(page.locator("article")).toHaveCount(10);
	await page
		.getByRole("link", { name: "เปิด คู่มือที่เก็บไว้อ่าน 1", exact: true })
		.click();
	await page.evaluate(() => window.dispatchEvent(new Event("messageopened")));
	await expect(page.locator("html")).toHaveAttribute(
		"data-opened",
		"https://example.test/guide/1",
	);
	await expect.poll(() => opens).toEqual([2]);

	const edit = page.getByRole("button", { name: /คู่มือที่เก็บไว้อ่าน 1 กลับมาอ่าน/ });
	await edit.focus();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toBeHidden();
	await expect(edit).toBeFocused();
	await edit.click();
	await page.getByRole("dialog").getByLabel("โน้ต").fill("ทบทวนในสัปดาห์หน้า");
	await page.getByRole("button", { name: "บันทึก", exact: true }).click();
	await expect(page.getByText("ทบทวนในสัปดาห์หน้า")).toBeVisible();
	expect(patches[0]).toMatchObject({
		id: 2,
		version: 1,
		patch: { note: "ทบทวนในสัปดาห์หน้า" },
	});

	await page
		.getByRole("checkbox", { name: "เลือก บันทึกข้อความจาก iPhone" })
		.press("Space");
	await page
		.getByRole("checkbox", { name: "เลือก คู่มือที่เก็บไว้อ่าน 1", exact: true })
		.check();
	await expect(page.getByText("เลือก 2")).toBeVisible();
	await page.locator(".bulk").getByRole("button", { name: "อ่านแล้ว" }).click();
	await expect(
		page
			.locator("article")
			.getByRole("button", { name: "อ่านแล้ว", exact: true }),
	).toHaveCount(2);
	expect(patches.slice(1)).toEqual([
		{ id: 1, version: 1, patch: { is_read: 1 } },
		{ id: 2, version: 2, patch: { is_read: 1 } },
	]);

	const target = page.getByRole("button", { name: "บทความ", exact: true });
	if (info.project.name === "desktop") {
		await page
			.locator("article")
			.filter({ hasText: "บันทึกข้อความจาก iPhone" })
			.dragTo(target);
	} else {
		await page
			.getByRole("checkbox", { name: "เลือก บันทึกข้อความจาก iPhone" })
			.check();
		await page.getByRole("combobox", { name: "ย้ายไป" }).selectOption("2");
	}
	await expect(
		page.locator("article").filter({ hasText: "บันทึกข้อความจาก iPhone" }),
	).toContainText("บทความ");
	expect(patches[3]).toEqual({ id: 1, version: 2, patch: { folder_id: 2 } });

	expired = true;
	await page.getByRole("button", { name: "โหลดใหม่" }).click();
	await expect(page.getByText("เปิด MindCache จาก Telegram")).toBeVisible();
	await expect(page.locator("article")).toHaveCount(0);
	expect(unexpected).toEqual([]);
});
