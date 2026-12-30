import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import type { Folder, Item, Patch, Row } from "../shared/bookmarks";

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

async function fixture(
	page: Page,
	exportSize = bookmarks.length,
	secondRow?: Partial<Row>,
	foldersReady?: Promise<void>,
) {
	const rows = structuredClone(bookmarks);
	Object.assign(rows[1], secondRow);
	const startup: string[] = [];
	const unexpected: string[] = [];
	const patches: { id: number; version: number; patch: Patch }[] = [];
	const opens: number[] = [];
	const bulk: { items: { id: number; version: number }[]; patch: Patch }[] = [];
	const exports: string[] = [];
	const state = {
		expired: false,
		rejectExport: false,
		mismatch: false,
		rejectBulk: false,
	};
	const items = rows
		.slice(0, exportSize)
		.map(
			({
				title,
				note,
				original_url,
				original_content,
				capture_source,
				tags,
				summary,
				favorite,
				is_read,
				created_at,
				deleted_at,
				folder,
			}) => ({
				title,
				note,
				original_url,
				original_content,
				capture_source,
				tags,
				summary,
				favorite,
				is_read,
				created_at,
				deleted_at,
				path: [folder],
			}),
		);
	const run = "fixture-run";
	const exportParts = (
		items.length > 10 ? [items.slice(0, 10), items.slice(10)] : [items]
	).map((items, index) => {
		const data = {
			run,
			part: index + 1,
			version: 1,
			items,
			next: index === 0 && exportSize > 10 ? 2 : null,
		};
		return {
			...data,
			checksum: createHash("sha256").update(JSON.stringify(data)).digest("hex"),
		};
	});
	const checksums = exportParts
		.filter((part) => part.items.length)
		.map((part) => part.checksum);
	const manifest = {
		run,
		parts: checksums.length,
		items: items.length,
		checksums,
	};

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
				if (state.expired) return route.fulfill({ status: 401, json: {} });
			}
			if (method === "GET" && path === "/api/folders") {
				await foldersReady;
				return route.fulfill({ json: folders });
			}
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
			if (method === "GET" && path === "/api/settings")
				return route.fulfill({
					json: { ai: "ข้อมูลจำลอง", aiState: { enabled: false, auto: false } },
				});
			if (method === "PATCH" && path === "/api/settings") {
				expect(request.postDataJSON()).toEqual({ ai: "off" });
				return route.fulfill({
					json: {
						ai: "ถอนความยินยอมแล้ว",
						aiState: { enabled: false, auto: false },
					},
				});
			}
			if (method === "GET" && path === "/api/export") {
				exports.push(url.search);
				const part = Number(url.searchParams.get("part"));
				const data = exportParts[part - 1];
				if (
					!data ||
					(part > 1 &&
						(url.searchParams.get("run") !== manifest.run ||
							state.rejectExport))
				)
					return route.fulfill({ status: 409, json: {} });
				return route.fulfill({
					json: {
						...data,
						...(data.next === null
							? {
									manifest: state.mismatch
										? { ...manifest, items: 99 }
										: manifest,
								}
							: {}),
					},
				});
			}
			if (method === "POST" && path === "/api/import") {
				const data = request.postDataJSON() as {
					version: number;
					commit: boolean;
					items: Item[];
				};
				expect(data).toMatchObject({
					version: 1,
					commit: false,
					items: [
						{
							title: items[0].title,
							original_content: items[0].original_content,
						},
					],
				});
				return route.fulfill({ json: { added: data.items.length } });
			}
			if (method === "GET" && path === "/api/bookmarks") {
				const cursor = url.searchParams.get("cursor");
				const offset = cursor === "next+10" ? 10 : 0;
				const query = url.searchParams.get("q") ?? "";
				const folder = url.searchParams.get("folder");
				const matches = rows.filter(
					(row) =>
						(row.deleted_at !== null) ===
							(url.searchParams.get("view") === "trash") &&
						row.title.includes(query) &&
						(!folder || row.folder_id === Number(folder)),
				);
				const current = matches.slice(offset, offset + 10);
				const hasMore = matches.length > offset + 10;
				return route.fulfill({
					json:
						url.searchParams.get("paged") === "1"
							? {
									items: current,
									hasMore,
									nextCursor: hasMore ? "next+10" : null,
								}
							: matches.slice(
									(Number(url.searchParams.get("page")) - 1) * 10,
									Number(url.searchParams.get("page")) * 10,
								),
				});
			}
			if (method === "POST" && path === "/api/bookmarks/bulk") {
				const data = request.postDataJSON() as (typeof bulk)[number];
				bulk.push(data);
				if (state.rejectBulk) return route.fulfill({ status: 409, json: {} });
				for (const item of data.items) {
					const row = rows.find((entry) => entry.id === item.id);
					expect(row?.version).toBe(item.version);
					if (!row) throw Error("unknown row");
					Object.assign(row, data.patch, { version: row.version + 1 });
					row.folder =
						folders.find((entry) => entry.id === row.folder_id)?.name ?? "";
					patches.push({ ...item, patch: data.patch });
				}
				return route.fulfill({ json: { updated: data.items.length } });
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
	if (!foldersReady)
		await expect(
			page.getByRole("button", { name: "คลังทั้งหมด 11", includeHidden: true }),
		).toHaveCount(1);
	return {
		rows,
		startup,
		unexpected,
		patches,
		opens,
		bulk,
		exports,
		state,
		items,
		manifest,
	};
}

test("library layout, theme, search, keyboard, bulk actions, drag and session", async ({
	page,
}, info) => {
	const { startup, unexpected, patches, opens, bulk, state } =
		await fixture(page);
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
	await page.getByRole("dialog").getByLabel("โน้ต").fill("  ทบทวนในสัปดาห์หน้า  ");
	await page.getByRole("button", { name: "บันทึก", exact: true }).click();
	await expect(page.getByText("ทบทวนในสัปดาห์หน้า")).toBeVisible();
	expect(patches[0]).toEqual({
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
	expect(bulk).toEqual([
		{
			items: [
				{ id: 1, version: 1 },
				{ id: 2, version: 2 },
			],
			patch: { is_read: 1 },
		},
	]);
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

	state.expired = true;
	await page.getByRole("button", { name: "โหลดใหม่" }).click();
	await expect(page.getByText("เปิด MindCache จาก Telegram")).toBeVisible();
	await expect(page.locator("article")).toHaveCount(0);
	expect(unexpected).toEqual([]);
});

test("A1 · incomplete exports cannot download and retries start a fresh run", async ({
	page,
}) => {
	const { state, exports, items, manifest, unexpected } = await fixture(page);
	await page.getByRole("button", { name: "ตั้งค่า" }).first().click();
	const download = page.getByRole("button", { name: "ส่งออก JSON" });
	const received: string[] = [];
	page.on("download", (file) => received.push(file.suggestedFilename()));
	state.rejectExport = true;
	await download.click();
	await expect(page.getByText("ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่")).toBeVisible();
	expect(exports).toEqual(["?part=1", "?run=fixture-run&part=2"]);
	expect(received).toEqual([]);
	state.rejectExport = false;
	state.mismatch = true;
	await download.click();
	await expect.poll(() => exports.length).toBe(4);
	await expect(page.getByText("ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่")).toBeVisible();
	expect(received).toEqual([]);
	state.mismatch = false;
	const pending = page.waitForEvent("download");
	await download.click();
	const file = await pending;
	expect(file.suggestedFilename()).toBe("mindcache.json");
	expect(JSON.parse(await readFile(await file.path(), "utf8"))).toEqual({
		version: 1,
		items,
		manifest,
	});
	expect(received).toEqual(["mindcache.json"]);
	expect(unexpected).toEqual([]);
});

test("A1 · a single-part download is readable by the JSON v1 importer", async ({
	page,
}) => {
	const { exports, items, manifest, unexpected } = await fixture(page, 1);
	await page.getByRole("button", { name: "ตั้งค่า" }).first().click();
	const pending = page.waitForEvent("download");
	await page.getByRole("button", { name: "ส่งออก JSON" }).click();
	const file = await pending;
	const buffer = await readFile(await file.path());
	expect(JSON.parse(buffer.toString())).toEqual({
		version: 1,
		items,
		manifest,
	});
	expect(exports).toEqual(["?part=1"]);
	await page.locator("input[type=file]").setInputFiles({
		name: file.suggestedFilename(),
		mimeType: "application/json",
		buffer,
	});
	await expect(page.getByText("ใหม่ 1 · ซ้ำ 0 · ผิดรูปแบบ 0")).toBeVisible();
	expect(unexpected).toEqual([]);
});

test("A2 · a conflict preserves the selection and never applies a partial mutation", async ({
	page,
}) => {
	const { state, rows, bulk, patches, unexpected } = await fixture(page);
	state.rejectBulk = true;
	await page.getByRole("checkbox").first().check();
	await page.getByRole("checkbox").nth(1).check();
	await page.locator(".bulk").getByRole("button", { name: "อ่านแล้ว" }).click();
	await expect(page.getByRole("alert")).toContainText("โหลดใหม่");
	await expect(page.getByText("เลือก 2")).toBeVisible();
	expect(bulk).toEqual([
		{
			items: [
				{ id: 1, version: 1 },
				{ id: 2, version: 1 },
			],
			patch: { is_read: 1 },
		},
	]);
	expect(patches).toEqual([]);
	expect(rows).toEqual(bookmarks);
	expect(unexpected).toEqual([]);
});

test("A3 · note edits preserve imported tags containing spaces", async ({
	page,
}) => {
	const tags = ["อ่าน ทีหลัง", "คู่มือ"];
	const { patches, rows, unexpected } = await fixture(page, bookmarks.length, {
		tags,
	});
	await page.getByRole("button", { name: /คู่มือที่เก็บไว้อ่าน 1 กลับมาอ่าน/ }).click();
	const dialog = page.getByRole("dialog");
	await dialog.getByLabel("โน้ต").fill("บันทึกเพิ่ม");
	await dialog.getByRole("button", { name: "บันทึก" }).click();
	await expect(dialog).toBeHidden();
	expect(patches).toEqual([{ id: 2, version: 1, patch: { note: "บันทึกเพิ่ม" } }]);
	expect(rows[1].tags).toEqual(tags);
	expect(unexpected).toEqual([]);
});

test("A3 · unchanged normalized fields do not trigger a PATCH and tags have a limit", async ({
	page,
}) => {
	const { patches, unexpected } = await fixture(page);
	const edit = page.getByRole("button", { name: /คู่มือที่เก็บไว้อ่าน 1 กลับมาอ่าน/ });
	await edit.click();
	const dialog = page.getByRole("dialog");
	await dialog.getByLabel("ชื่อ").fill(" คู่มือที่เก็บไว้อ่าน 1 ");
	await dialog.getByLabel("แท็ก").fill("อ่าน คู่มือ อ่าน");
	await dialog.getByRole("button", { name: "บันทึก" }).click();
	await expect(dialog).toBeHidden();
	expect(patches).toEqual([]);
	await edit.click();
	await dialog
		.getByLabel("แท็ก")
		.fill(Array.from({ length: 21 }, (_, i) => "แท็ก" + i).join(" "));
	await dialog.getByRole("button", { name: "บันทึก" }).click();
	await expect(dialog.getByRole("alert")).toContainText("20");
	expect(patches).toEqual([]);
	expect(unexpected).toEqual([]);
});

test("A4 · removing the final item returns to the previous page and disables next", async ({
	page,
}) => {
	const { rows, unexpected } = await fixture(page);
	const next = page.getByRole("button", { name: "ถัดไป", exact: true });
	await next.click();
	await expect(page.locator("article")).toHaveCount(1);
	await page.getByRole("checkbox").check();
	page.once("dialog", (dialog) => dialog.accept());
	await page.locator(".bulk").getByRole("button", { name: "ลบ" }).click();
	await expect(page.getByText("หน้า 1", { exact: true })).toBeVisible();
	await expect(page.locator("article")).toHaveCount(10);
	await expect(next).toBeDisabled();
	expect(rows.at(-1)?.deleted_at).toBe(now.valueOf());
	expect(unexpected).toEqual([]);
});

test("A5 · settings use typed AI state even with an unrelated status message", async ({
	page,
}) => {
	const { unexpected } = await fixture(page);
	await page.getByRole("button", { name: "ตั้งค่า" }).first().click();
	await expect(page.getByText("ข้อมูลจำลอง")).toBeVisible();
	await expect(page.getByText("สถานะการทำงาน · ปิด · อัตโนมัติ ปิด")).toBeVisible();
	await page.getByRole("button", { name: "ปิด AI" }).click();
	await expect(page.getByText("ถอนความยินยอมแล้ว")).toBeVisible();
	expect(unexpected).toEqual([]);
});

test("A3 · note edits preserve a folder missing from the menu", async ({
	page,
}) => {
	const { rows, patches } = await fixture(page, undefined, {
		folder_id: 3,
		folder: "หมวดเดิม",
	});
	await page.getByRole("button", { name: /คู่มือที่เก็บไว้อ่าน 1 กลับมาอ่าน/ }).click();
	const dialog = page.getByRole("dialog");
	await dialog.getByLabel("โน้ต").fill("แก้เฉพาะโน้ต");
	await dialog.getByRole("button", { name: "บันทึก" }).click();
	await expect(dialog).toBeHidden();
	expect(patches).toEqual([
		{ id: 2, version: 1, patch: { note: "แก้เฉพาะโน้ต" } },
	]);
	expect(rows[1].folder_id).toBe(3);
});

test("A3 · late folder options retain the original selection and allow deliberate moves", async ({
	page,
}) => {
	let release!: () => void;
	const ready = new Promise<void>((resolve) => {
		release = resolve;
	});
	const { rows, patches } = await fixture(
		page,
		undefined,
		{ folder_id: 2, folder: "บทความ" },
		ready,
	);
	await page.getByRole("button", { name: /คู่มือที่เก็บไว้อ่าน 1 กลับมาอ่าน/ }).click();
	const dialog = page.getByRole("dialog");
	const folder = dialog.getByLabel("หมวด");
	const pending = await folder.inputValue();
	release();
	await expect(folder.locator("option")).toHaveCount(2);
	expect(pending).toBe("2");
	await expect(folder).toHaveValue("2");
	await folder.selectOption("1");
	await dialog.getByRole("button", { name: "บันทึก" }).click();
	await expect(dialog).toBeHidden();
	expect(patches).toEqual([{ id: 2, version: 1, patch: { folder_id: 1 } }]);
	expect(rows[1].folder_id).toBe(1);
});

test("A3 · multiline titles and CRLF notes survive unrelated edits", async ({
	page,
}) => {
	const original = { title: "Alpha\nBeta", note: "บรรทัดแรก\r\nต่อมา" };
	const { rows, patches } = await fixture(page, undefined, original);
	const edit = page
		.locator("article")
		.nth(1)
		.getByRole("button", { name: /Alpha/ })
		.first();
	const dialog = page.getByRole("dialog");
	const save = dialog.getByRole("button", { name: "บันทึก" });
	await edit.click();
	await save.click();
	await expect(dialog).toBeHidden();
	expect(patches).toEqual([]);
	await edit.click();
	await dialog.getByLabel("โน้ต").fill("โน้ตใหม่");
	await save.click();
	await expect(dialog).toBeHidden();
	expect(patches).toEqual([{ id: 2, version: 1, patch: { note: "โน้ตใหม่" } }]);
	expect(rows[1].title).toBe(original.title);
});

test("A1 · enforce the UTF-8 import limit on the entire download", async ({
	page,
}) => {
	const { items, manifest, unexpected } = await fixture(page, 1);
	// Pad the manifest to exercise real byte sizes without thousands of API requests.
	const padded = Object.assign(manifest, { padding: "" });
	const size = Buffer.byteLength(
		JSON.stringify({ version: 1, items, manifest }),
	);
	const remaining = 16_000_000 - size;
	padded.padding =
		"ก".repeat(Math.floor(remaining / 3)) + "x".repeat(remaining % 3);
	await page.getByRole("button", { name: "ตั้งค่า" }).first().click();
	const download = page.getByRole("button", { name: "ส่งออก JSON" });
	const received: string[] = [];
	page.on("download", (file) => received.push(file.suggestedFilename()));
	const pending = page.waitForEvent("download");
	await download.click();
	const file = await pending;
	expect((await readFile(await file.path())).byteLength).toBe(16_000_000);
	padded.padding += "x";
	await download.click();
	await expect(page.getByText(/16 MB.*\/export/)).toBeVisible();
	expect(received).toEqual(["mindcache.json"]);
	expect(unexpected).toEqual([]);
});

test("A2 · trash offers only bulk restore and sends the entire selection", async ({
	page,
	isMobile,
}) => {
	const { rows, bulk, unexpected } = await fixture(page);
	rows[0].deleted_at = rows[1].deleted_at = now.valueOf();
	if (isMobile)
		await page.getByRole("button", { name: "เมนู", exact: true }).click();
	await page.getByRole("button", { name: "ถังขยะ", exact: true }).click();
	const select = page.getByRole("checkbox");
	await expect(select).toHaveCount(2);
	await select.first().check();
	await select.last().check();
	const bar = page.locator(".bulk");
	await expect(bar.getByText("เลือก 2", { exact: true })).toBeVisible();
	await expect(bar.getByRole("combobox", { name: "ย้ายไป" })).toHaveCount(0);
	await expect(
		bar.getByRole("button", { name: "อ่านแล้ว", exact: true }),
	).toHaveCount(0);
	await bar.getByRole("button", { name: "กู้คืน", exact: true }).click();
	await expect(select).toHaveCount(0);
	expect(bulk).toEqual([
		{
			items: [
				{ id: 1, version: 1 },
				{ id: 2, version: 1 },
			],
			patch: { deleted_at: null },
		},
	]);
	expect(rows.slice(0, 2).map((r) => r.deleted_at)).toEqual([null, null]);
	expect(unexpected).toEqual([]);
});
