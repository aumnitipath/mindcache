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
		rejectList: false,
		rejectPatch: false,
		rejectSession: false,
		sessionUnavailable: false,
		listReady: undefined as Promise<void> | undefined,
		newerTrash: false,
		rediscovery: undefined as Row[] | undefined,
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
		const back = new Set<() => void>();
		const webApp = {
			BackButton: {
				show: () => {
					document.documentElement.dataset.back = "visible";
				},
				hide: () => {
					document.documentElement.dataset.back = "hidden";
				},
				onClick: (handler: () => void) => back.add(handler),
				offClick: (handler: () => void) => back.delete(handler),
			},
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
		window.addEventListener("messageback", () => {
			for (const handler of back) handler();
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
				return state.rejectSession
					? route.abort("internetdisconnected")
					: route.fulfill({
							status: state.sessionUnavailable ? 503 : 401,
							json: {},
						});
			if (method === "POST" && path === "/api/session/reload")
				return state.sessionUnavailable
					? route.fulfill({ status: 503, json: {} })
					: route.fulfill({ json: { token: "fixture-bearer" } });
			if (method === "DELETE" && path === "/api/session")
				return route.fulfill({ json: { ok: true } });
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
				await state.listReady;
				if (state.rejectList) return route.abort("internetdisconnected");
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
									rediscovery:
										url.searchParams.get("rediscovery") === "1"
											? state.rediscovery
											: undefined,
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
				if (
					state.rejectBulk ||
					data.items.some(
						({ id, version }) =>
							rows.find((row) => row.id === id)?.version !== version,
					)
				)
					return route.fulfill({ status: 409, json: {} });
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
			if (method === "GET" && /^\/api\/bookmarks\/\d+\/related$/.test(path))
				return route.fulfill({ json: [] });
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
				if (state.rejectPatch) return route.fulfill({ status: 409, json: {} });
				patches.push({ id: row.id, ...data });
				Object.assign(row, data.patch, { version: row.version + 1 });
				if (state.newerTrash && data.patch.deleted_at) {
					row.deleted_at = now.valueOf() + 60_000;
					row.version += 2;
				}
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
			page.locator(".sidebar .nav-list button").filter({ hasText: "บทความ" }),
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
	await page.addInitScript(() =>
		localStorage.setItem("mindcache-appearance", "telegram"),
	);
	const { startup, unexpected, patches, opens, bulk, state } =
		await fixture(page);
	const startupRequests = [...startup].sort();
	expect(startupRequests).toEqual([
		"GET /api/bookmarks",
		"GET /api/folders",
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

	const edit = page.getByRole("button", {
		name: "แก้ไข คู่มือที่เก็บไว้อ่าน 1",
		exact: true,
	});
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
	await page
		.getByRole("button", { name: "แก้ไข คู่มือที่เก็บไว้อ่าน 1", exact: true })
		.click();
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
	const edit = page.getByRole("button", {
		name: "แก้ไข คู่มือที่เก็บไว้อ่าน 1",
		exact: true,
	});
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
	await page
		.getByRole("button", { name: "แก้ไข คู่มือที่เก็บไว้อ่าน 1", exact: true })
		.click();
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
	await page
		.getByRole("button", { name: "แก้ไข คู่มือที่เก็บไว้อ่าน 1", exact: true })
		.click();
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
		await page
			.getByRole("navigation", { name: "เมนูหลัก" })
			.getByRole("button", { name: "หมวด", exact: true })
			.click();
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

test("C1 · failed search offers retry without showing results from another query", async ({
	page,
}) => {
	const { state } = await fixture(page);
	state.rejectList = true;
	const search = page.getByRole("searchbox", { name: "ค้นหา" });
	await search.fill("คู่มือที่เก็บไว้อ่าน 10");
	await expect(page.getByRole("alert")).toContainText("โหลดรายการไม่ได้");
	await expect(page.locator("article")).toHaveCount(0);
	await expect(page.getByText("ไม่พบผลการค้นหา")).toBeHidden();
	state.rejectList = false;
	await page.getByRole("button", { name: "ลองใหม่" }).click();
	await expect(search).toHaveValue("คู่มือที่เก็บไว้อ่าน 10");
	await expect(page.locator("article")).toHaveCount(1);
	await expect(page.locator("article")).toContainText("คู่มือที่เก็บไว้อ่าน 10");
});

test("C1 · layout and sheet at Thai content widths in both themes", async ({
	browser,
}, info) => {
	const mobile = info.project.name === "mobile";
	const sizes = mobile
		? [
				{ width: 320, height: 660 },
				{ width: 390, height: 844 },
				{ width: 430, height: 860 },
				{ width: 844, height: 390 },
			]
		: [
				{ width: 768, height: 1024 },
				{ width: 1366, height: 900 },
			];
	for (const viewport of sizes) {
		const page = await browser.newPage({
			viewport,
			isMobile: mobile,
			hasTouch: mobile,
			reducedMotion: "reduce",
			baseURL: "https://test.example",
		});
		try {
			await page.addInitScript(() =>
				localStorage.setItem("mindcache-appearance", "telegram"),
			);
			const title = "คู่มือจัดการประสิทธิภาพสำหรับทีมพัฒนาที่เก็บไว้อ่านซ้ำ ".repeat(3).trim();
			const { unexpected, opens, patches } = await fixture(page, 11, {
				title,
				original_url: "https://example.test/" + "long".repeat(250),
				tags: ["รายละเอียดสำหรับทีม ".repeat(3).trim(), "หัวข้อ", "อีกแท็ก"],
				note: "ทบทวนผลก่อนปรับคำสั่งค้นหาในฐานข้อมูล",
			});
			await expect(
				page.getByRole("button", {
					name: viewport.width < 1024 ? "รายการ" : "ตาราง",
					exact: true,
				}),
			).toHaveAttribute("aria-pressed", "true");
			const card = page.locator("article").filter({ hasText: title });
			const favorite = card.getByRole("button", { name: "สลับรายการโปรด" });
			const open = card.getByRole("link", { name: "เปิด " + title });
			await favorite.click();
			await expect(favorite).toHaveAttribute("aria-pressed", "false");
			expect(patches[0]).toEqual({ id: 2, version: 1, patch: { favorite: 0 } });
			await open.click();
			await expect.poll(() => opens).toEqual([2]);

			for (const theme of ["light", "dark"]) {
				if (theme === "dark") {
					await page.evaluate(() =>
						window.dispatchEvent(new Event("messagetheme")),
					);
				}
				await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
				await expect
					.poll(() =>
						page.evaluate(() => {
							const main = document.querySelector("main");
							return (
								!!main &&
								main.scrollWidth <= main.clientWidth &&
								document.documentElement.scrollWidth <= window.innerWidth
							);
						}),
					)
					.toBe(true);
				const filters = page.getByRole("group", { name: "ตัวกรอง" });
				for (const control of [
					favorite,
					open,
					card.getByRole("checkbox"),
					...(await filters.getByRole("button").all()),
				]) {
					const bounds = await control.boundingBox();
					expect(bounds?.width).toBeGreaterThanOrEqual(44);
					expect(bounds?.height).toBeGreaterThanOrEqual(44);
				}
				await page.locator("main").evaluate((element) => {
					element.scrollTop = 0;
				});
				await page.screenshot({
					path: info.outputPath(`library-${viewport.width}-${theme}.png`),
					animations: "disabled",
				});
			}
			const editor = card.getByRole("button", {
				name: new RegExp("แก้ไข " + title.slice(0, 30)),
			});
			await editor.focus();
			await page.keyboard.press("Enter");
			const sheet = page.getByRole("dialog", { name: "แก้ไขบุ๊กมาร์ก" });
			await expect(sheet).toBeVisible();
			await expect(page.locator("html")).toHaveAttribute(
				"data-back",
				"visible",
			);
			await page.keyboard.press("Shift+Tab");
			await page.keyboard.press("Tab");
			await expect
				.poll(() =>
					sheet.evaluate((element) => element.contains(document.activeElement)),
				)
				.toBe(true);
			// Simulate a reduced visual viewport and a Telegram bottom inset.
			await page.evaluate(() =>
				document.documentElement.style.setProperty(
					"--tg-content-safe-area-inset-bottom",
					"22px",
				),
			);
			const focusedNote = sheet.getByLabel("โน้ต");
			await focusedNote.focus();
			await page.setViewportSize({ ...viewport, height: 390 });
			await expect
				.poll(() =>
					focusedNote.evaluate((element) => {
						const control = element.getBoundingClientRect();
						const body = element
							.closest(".sheet-body")
							?.getBoundingClientRect();
						return (
							body &&
							Math.min(control.bottom, body.bottom) -
								Math.max(control.top, body.top)
						);
					}),
				)
				.toBeGreaterThanOrEqual(24);
			const save = sheet.getByRole("button", { name: "บันทึก", exact: true });
			const action = await save.boundingBox();
			expect((action?.y ?? 390) + (action?.height ?? 0)).toBeLessThanOrEqual(
				368,
			);
			await page.screenshot({
				path: info.outputPath(`sheet-${viewport.width}-dark.png`),
				animations: "disabled",
			});
			await page.evaluate(() => window.dispatchEvent(new Event("messageback")));
			await expect(sheet).toBeHidden();
			await expect(page.locator("html")).toHaveAttribute("data-back", "hidden");
			await expect(editor).toBeFocused();
			expect(unexpected).toEqual([]);
		} finally {
			await page.close();
		}
	}
});

test("C1 · conflict keeps the draft and a trash move can be undone on version", async ({
	page,
}) => {
	const { state, rows, bulk, unexpected } = await fixture(page);
	const card = page
		.locator("article")
		.filter({ hasText: "คู่มือที่เก็บไว้อ่าน 1" })
		.first();
	const edit = card.getByRole("button", {
		name: "แก้ไข คู่มือที่เก็บไว้อ่าน 1",
		exact: true,
	});
	await edit.click();
	const sheet = page.getByRole("dialog", { name: "แก้ไขบุ๊กมาร์ก" });
	const note = sheet.getByLabel("โน้ต");
	await note.fill("ร่างที่ยังไม่ได้บันทึก");
	state.rejectPatch = true;
	await sheet.getByRole("button", { name: "บันทึก", exact: true }).click();
	await expect(sheet.getByRole("alert")).toContainText("โหลดใหม่");
	await expect(note).toHaveValue("ร่างที่ยังไม่ได้บันทึก");
	expect(rows[1].note).toBe("กลับมาอ่านตอนมีเวลา");
	await page.keyboard.press("Escape");
	state.rejectPatch = false;
	await edit.click();
	page.once("dialog", (dialog) => dialog.accept());
	await sheet.getByRole("button", { name: "ลบ", exact: true }).click();
	await expect(
		page.getByRole("status").filter({ hasText: "ย้าย 1 รายการลงถังขยะแล้ว" }),
	).toBeVisible();
	await page.getByRole("button", { name: "เลิกทำ" }).click();
	await expect(
		page.getByRole("status").filter({ hasText: "กู้คืนแล้ว" }),
	).toBeVisible();
	expect(bulk.at(-1)).toEqual({
		items: [{ id: 2, version: 2 }],
		patch: { deleted_at: null },
	});
	expect(rows[1]).toMatchObject({
		deleted_at: null,
		version: 3,
		note: "กลับมาอ่านตอนมีเวลา",
	});
	expect(unexpected).toEqual([]);
});

test("C1 · undo stays in view after trashing the last card on a scrolled page", async ({
	page,
}) => {
	const { rows, unexpected } = await fixture(page);
	const last = page.getByRole("button", {
		name: "แก้ไข คู่มือที่เก็บไว้อ่าน 9",
		exact: true,
	});
	await last.scrollIntoViewIfNeeded();
	expect(
		await page.locator("main").evaluate((el) => el.scrollTop),
	).toBeGreaterThan(0);
	await last.click();
	page.once("dialog", (dialog) => dialog.accept());
	await page
		.getByRole("dialog")
		.getByRole("button", { name: "ลบ", exact: true })
		.click();
	await expect(
		page.getByRole("button", { name: "แก้ไข คู่มือที่เก็บไว้อ่าน 10" }),
	).toBeVisible();
	const undo = page.getByRole("button", { name: "เลิกทำ" });
	await expect(undo).toBeInViewport({ ratio: 1 });
	await undo.click();
	await expect(undo).toBeHidden();
	await expect(last).toBeVisible();
	expect(rows[9]).toMatchObject({ deleted_at: null, version: 3 });
	expect(unexpected).toEqual([]);
});

test("C1 · only layout is stored before a theme is chosen and secondary pages load on demand", async ({
	page,
}, info) => {
	const { startup, unexpected } = await fixture(page);
	const desktop = info.project.name === "desktop";
	await page
		.getByRole("button", { name: desktop ? "รายการ" : "ตาราง", exact: true })
		.click();
	await page.getByRole("searchbox").fill("คำค้นส่วนตัวจำลอง");
	await expect(page.getByText("ไม่พบผลการค้นหา")).toBeVisible();
	expect(
		await page.evaluate(() => ({
			local: { ...localStorage },
			session: { ...sessionStorage },
		})),
	).toEqual({
		local: { "mindcache-layout": desktop ? "list" : "grid" },
		session: {},
	});
	await expect(page.getByRole("button", { name: "ล้างตัวกรอง" })).toBeVisible();
	await page.getByRole("button", { name: "ล้างตัวกรอง" }).click();
	await expect(page.locator("article")).toHaveCount(10);
	expect(startup).not.toContain("GET /api/stats");
	expect(startup).not.toContain("GET /api/settings");
	expect(startup.filter((entry) => entry === "GET script")).toHaveLength(1);
	await page.reload();
	await expect(page.getByRole("searchbox")).toHaveValue("");
	await expect(
		page.getByRole("button", {
			name: desktop ? "รายการ" : "ตาราง",
			exact: true,
		}),
	).toHaveAttribute("aria-pressed", "true");
	await page.getByRole("button", { name: "ตั้งค่า", exact: true }).first().click();
	await expect(
		page.getByRole("heading", { name: "นำเข้าและสำรองข้อมูล" }),
	).toBeVisible();
	expect(startup).toContain("GET /api/settings");
	expect(startup).not.toContain("GET /api/stats");
	if (!desktop)
		await page
			.getByRole("navigation", { name: "เมนูหลัก" })
			.getByRole("button", { name: "หมวด", exact: true })
			.click();
	await page.getByRole("button", { name: "ภาพรวม", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "บันทึกย้อนหลัง 30 วัน" }),
	).toBeVisible();
	expect(startup).toContain("GET /api/stats");
	expect(unexpected).toEqual([]);
});

test("C1 · initial connection can retry and an empty library offers capture", async ({
	page,
}) => {
	const { state, rows, unexpected } = await fixture(page);
	rows.splice(0);
	state.rejectSession = true;
	await page.reload();
	await expect(
		page.getByRole("heading", { name: "เชื่อมต่อ MindCache ไม่ได้" }),
	).toBeVisible();
	state.rejectSession = false;
	await page.getByRole("button", { name: "ลองใหม่" }).click();
	const empty = page.locator(".empty");
	await expect(
		empty.getByRole("heading", { name: "ยังไม่มีรายการ" }),
	).toBeVisible();
	await empty.getByRole("button", { name: "เพิ่มลิงก์" }).click();
	await expect(page.getByRole("dialog", { name: "เพิ่มลิงก์" })).toBeVisible();
	expect(unexpected).toEqual([]);
});

test("C1 · undo cannot restore a later trash operation from a fresher PATCH response", async ({
	page,
}) => {
	const { state, rows, bulk } = await fixture(page);
	state.newerTrash = true;
	await page
		.getByRole("button", { name: "แก้ไข คู่มือที่เก็บไว้อ่าน 1", exact: true })
		.click();
	page.once("dialog", (dialog) => dialog.accept());
	await page
		.getByRole("dialog")
		.getByRole("button", { name: "ลบ", exact: true })
		.click();
	await page.getByRole("button", { name: "เลิกทำ" }).click();
	await expect.poll(() => bulk.at(-1)?.items).toEqual([{ id: 2, version: 2 }]);
	await expect(page.getByRole("alert")).toContainText("โหลดใหม่");
	expect(rows[1]).toMatchObject({
		deleted_at: now.valueOf() + 60_000,
		version: 4,
	});
});

test("C1 · stale card actions wait for the refreshed row version", async ({
	page,
}) => {
	const { state, patches } = await fixture(page);
	let release!: () => void;
	state.listReady = new Promise<void>((resolve) => {
		release = resolve;
	});
	const edit = page.getByRole("button", {
		name: "แก้ไข คู่มือที่เก็บไว้อ่าน 1",
		exact: true,
	});
	const card = page.locator("article").filter({ has: edit });
	try {
		await card.getByRole("button", { name: "สลับรายการโปรด" }).click();
		await expect.poll(() => patches.length).toBe(1);
		await expect(edit).toHaveAttribute("aria-disabled", "true");
		await edit.dispatchEvent("click");
		await expect(page.getByRole("dialog")).toBeHidden();
	} finally {
		release();
	}
	await edit.click();
	await page.getByRole("dialog").getByLabel("โน้ต").fill("บันทึกจากข้อมูลล่าสุด");
	await page.getByRole("button", { name: "บันทึก", exact: true }).click();
	await expect.poll(() => patches.at(-1)?.version).toBe(2);
});

test("C1 · manual trash recovery clears the previous undo action", async ({
	page,
}, info) => {
	const { rows } = await fixture(page);
	await page
		.getByRole("button", { name: "แก้ไข คู่มือที่เก็บไว้อ่าน 1", exact: true })
		.click();
	page.once("dialog", (dialog) => dialog.accept());
	await page
		.getByRole("dialog")
		.getByRole("button", { name: "ลบ", exact: true })
		.click();
	await expect(page.getByRole("button", { name: "เลิกทำ" })).toBeVisible();
	if (info.project.name === "mobile")
		await page
			.getByRole("navigation", { name: "เมนูหลัก" })
			.getByRole("button", { name: "หมวด", exact: true })
			.click();
	await page.getByRole("button", { name: "ถังขยะ", exact: true }).click();
	await page.getByRole("button", { name: "กู้คืน", exact: true }).click();
	await expect(page.getByRole("button", { name: "เลิกทำ" })).toBeHidden();
	expect(rows[1]).toMatchObject({ deleted_at: null, version: 3 });
});

test("C1 · server unavailable can retry and deliberate logout has no expiry notice", async ({
	page,
}) => {
	const { state } = await fixture(page);
	state.sessionUnavailable = true;
	await page.reload();
	await expect(
		page.getByRole("heading", { name: "เชื่อมต่อ MindCache ไม่ได้" }),
	).toBeVisible();
	state.sessionUnavailable = false;
	await page.getByRole("button", { name: "ลองใหม่" }).click();
	await page.getByRole("button", { name: "ตั้งค่า", exact: true }).first().click();
	await page.getByRole("button", { name: "ออกจากระบบ", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "เปิด MindCache จาก Telegram" }),
	).toBeVisible();
	await expect(page.getByText("เซสชันหมดอายุ", { exact: false })).toBeHidden();
});

test("C1 · closing details preserves the library scroll and cursor page", async ({
	page,
}) => {
	await fixture(page);
	const target = page.getByRole("button", {
		name: "แก้ไข คู่มือที่เก็บไว้อ่าน 9",
		exact: true,
	});
	const main = page.locator("main");
	await target.scrollIntoViewIfNeeded();
	const initialScroll = await main.evaluate((element) => element.scrollTop);
	expect(initialScroll).toBeGreaterThan(0);
	await target.click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(target).toBeFocused();
	expect(await main.evaluate((element) => element.scrollTop)).toBe(
		initialScroll,
	);
	await page.getByRole("button", { name: "ถัดไป", exact: true }).click();
	const older = page.getByRole("button", {
		name: "แก้ไข คู่มือที่เก็บไว้อ่าน 10",
		exact: true,
	});
	await older.click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(older).toBeFocused();
	await expect(page.getByText("หน้า 2", { exact: true })).toBeVisible();
	await expect(page.locator("article")).toHaveCount(1);
});

test("appearance defaults to dark and keeps the owner's choice after reload", async ({
	page,
}, info) => {
	const { unexpected } = await fixture(page);
	const theme = page.locator("html");
	await expect(theme).toHaveAttribute("data-theme", "dark");
	await expect(theme).toHaveCSS("color-scheme", "dark");
	await page.evaluate(() => window.dispatchEvent(new Event("messagetheme")));
	await expect(theme).toHaveAttribute("data-theme", "dark");
	const settings = page
		.getByRole("button", { name: "ตั้งค่า", exact: true })
		.first();
	await settings.click();
	const appearance = page.getByRole("group", { name: "ธีมหน้าจอ" });
	await expect(appearance).toBeVisible();
	for (const button of await appearance.getByRole("button").all()) {
		const bounds = await button.boundingBox();
		expect(bounds?.width).toBeGreaterThanOrEqual(44);
		expect(bounds?.height).toBeGreaterThanOrEqual(44);
	}
	await page.screenshot({ path: info.outputPath("appearance-dark.png") });
	await expect(
		appearance.getByRole("button", { name: "มืด", exact: true }),
	).toHaveAttribute("aria-pressed", "true");
	await appearance.getByRole("button", { name: "สว่าง", exact: true }).click();
	await expect(theme).toHaveAttribute("data-theme", "light");
	await expect(theme).toHaveCSS("color-scheme", "light");
	await page.evaluate(() => window.dispatchEvent(new Event("messagetheme")));
	await expect(theme).toHaveAttribute("data-theme", "light");
	await page.reload();
	await expect(theme).toHaveAttribute("data-theme", "light");
	await settings.click();
	await appearance
		.getByRole("button", { name: "ตาม Telegram", exact: true })
		.click();
	await expect(theme).toHaveAttribute("data-theme", "light");
	await page.evaluate(() => window.dispatchEvent(new Event("messagetheme")));
	await expect(theme).toHaveAttribute("data-theme", "dark");
	await appearance.getByRole("button", { name: "มืด", exact: true }).click();
	const library = info.project.name === "mobile" ? "คลัง" : "คลังทั้งหมด";
	await page.getByRole("button", { name: library, exact: true }).click();
	await expect(page.getByRole("heading", { name: "คลังทั้งหมด" })).toBeVisible();
	await expect(theme).toHaveAttribute("data-theme", "dark");
	const storedAppearance = await page.evaluate(() =>
		localStorage.getItem("mindcache-appearance"),
	);
	expect(storedAppearance).toBe("dark");
	expect(unexpected).toEqual([]);
});

test("theme selection works for the current session if WebView blocks storage", async ({
	page,
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(window, "localStorage", {
			get() {
				throw new DOMException("Storage blocked", "SecurityError");
			},
		});
	});
	await fixture(page);
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
	const settings = page
		.getByRole("button", { name: "ตั้งค่า", exact: true })
		.first();
	await settings.click();
	await page.getByRole("button", { name: "สว่าง", exact: true }).click();
	await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
	await page.reload();
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
	await expect(page.locator("article")).toHaveCount(10);
});

test("D2 related links and text preserve drafts and ignore unusable links", async ({
	page,
}) => {
	const { unexpected, opens, patches } = await fixture(page);
	await page.route("**/api/bookmarks/2/related", (route) =>
		route.fulfill({
			json: [
				{ ...bookmarks[2], reason: "แท็กเดียวกัน #อ่าน" },
				{ ...bookmarks[0], reason: "หมวดเดียวกัน Inbox" },
				{
					...bookmarks[3],
					original_url: "javascript:void(0)",
					reason: "หมวดเดียวกัน Inbox",
				},
			],
		}),
	);
	await page
		.getByRole("button", { name: "แก้ไข " + bookmarks[1].title, exact: true })
		.click();
	const dialog = page.getByRole("dialog");
	const note = dialog.getByLabel("โน้ต");
	await note.fill("ร่างของฉัน");
	const region = dialog.getByRole("region", { name: "รายการที่เกี่ยวข้อง" });
	await expect(region.getByRole("link")).toHaveCount(1);
	await region.locator("summary").click();
	await expect(region.getByText(/ข้อความสมมติสำหรับทดสอบ/)).toBeVisible();
	await region.getByRole("link").click();
	await expect.poll(() => opens).toEqual([3]);
	await expect(note).toHaveValue("ร่างของฉัน");
	await page.keyboard.press("Escape");
	await page
		.getByRole("button", { name: bookmarks[0].title, exact: true })
		.click();
	await expect(region).toHaveCount(0);
	expect(patches).toEqual([]);
	expect(unexpected).toEqual([]);
});

test("D3 opens safe links without marking read and removes stale suggestions on refresh", async ({
	page,
}, info) => {
	await page.addInitScript(() =>
		localStorage.setItem("mindcache-appearance", "telegram"),
	);
	const { state, opens, patches, unexpected } = await fixture(page);
	state.rediscovery = [
		{ ...bookmarks[10], title: "กำลังอ่านคู่มือเก็บข้อมูลภาษาไทย".repeat(6) },
		{ ...bookmarks[9], original_url: "javascript:void(0)" },
		{ ...bookmarks[8], title: "บทความจากคลัง" },
	];
	const refresh = page.getByRole("button", { name: "โหลดใหม่" });
	await refresh.click();
	const region = page.getByRole("region", { name: "กลับมาอ่าน" });
	await expect(region.getByRole("link")).toHaveCount(2);
	await expect(region.getByRole("link").first()).toHaveAttribute(
		"href",
		bookmarks[10].original_url,
	);
	await page.screenshot({ path: info.outputPath("rediscovery-light.png") });
	await page.evaluate(() => window.dispatchEvent(new Event("messagetheme")));
	await page.screenshot({ path: info.outputPath("rediscovery-dark.png") });
	expect(
		await region.evaluate(
			(element) => element.scrollWidth <= element.clientWidth,
		),
	).toBe(true);
	expect(opens).toEqual([]);
	await region.getByRole("link").first().click();
	await expect.poll(() => opens).toEqual([11]);
	await page.evaluate(() => window.dispatchEvent(new Event("messageopened")));
	await expect(page.locator("html")).toHaveAttribute(
		"data-opened",
		bookmarks[10].original_url,
	);
	expect(patches).toEqual([]);
	let release!: () => void;
	state.listReady = new Promise<void>((resolve) => {
		release = resolve;
	});
	state.rediscovery = [];
	const list = page.getByRole("region", { name: "บุ๊กมาร์ก" });
	try {
		await refresh.click();
		await expect(list).toHaveAttribute("aria-busy", "true");
		await expect(region).toHaveCount(0);
	} finally {
		release();
	}
	await expect(list).toHaveAttribute("aria-busy", "false");
	await expect(region).toHaveCount(0);
	await expect(page.locator("article")).toHaveCount(10);
	expect(unexpected).toEqual([]);
});

test("D4 · favorite refreshes only the list, stale searches are aborted and settings stays isolated", async ({
	page,
}) => {
	const { startup, unexpected } = await fixture(page);
	const requests = () => startup.filter((x) => x.startsWith("GET /api/"));
	const card = page.locator("article").first();
	await card.getByRole("button", { name: "สลับรายการโปรด" }).click();
	await expect
		.poll(() => requests().filter((x) => x === "GET /api/bookmarks").length)
		.toBe(2);
	expect(requests()).toHaveLength(4);
	let release!: () => void;
	const hold = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/api/bookmarks?**", async (route) => {
		if (new URL(route.request().url()).searchParams.get("q") !== "เก่า")
			return route.fallback();
		await hold;
		return route.fulfill({
			json: { items: [], hasMore: false, nextCursor: null },
		});
	});
	const input = page.getByRole("searchbox");
	const old = page.waitForRequest(
		(r) => new URL(r.url()).searchParams.get("q") === "เก่า",
	);
	const aborted = page.waitForEvent(
		"requestfailed",
		(r) => new URL(r.url()).searchParams.get("q") === "เก่า",
	);
	await input.fill("เก่า");
	await old;
	await input.fill("คู่มือ");
	await input.fill("คู่มือที่เก็บไว้อ่าน 10");
	try {
		await expect(page.locator("article")).toHaveCount(1);
		await expect(card).toContainText("คู่มือที่เก็บไว้อ่าน 10");
		await aborted;
	} finally {
		release();
	}
	const before = requests().length;
	await page.getByRole("button", { name: "ตั้งค่า", exact: true }).first().click();
	await expect(page.getByText(/สถานะการทำงาน/)).toBeVisible();
	expect(requests().slice(before)).toEqual(["GET /api/settings"]);
	expect(unexpected).toEqual([]);
});

test("D4 · failed tags leave the folder panel usable and retry only tags", async ({
	page,
}) => {
	const { startup } = await fixture(page);
	await page.route("**/api/tags", (r) => r.fulfill({ status: 500, json: {} }), {
		times: 1,
	});
	await page.getByRole("button", { name: "โหลดใหม่" }).click();
	await expect(page.getByText("โหลดแท็กไม่ได้")).toBeVisible({ timeout: 3000 });
	await expect(page.locator("article")).toHaveCount(10);
	await expect(
		page.locator(".sidebar .nav-list button").filter({ hasText: "บทความ" }),
	).toHaveCount(1);
	const n = startup.length;
	await page.getByRole("button", { name: "โหลดแท็กใหม่" }).click();
	await expect(page.getByText("โหลดแท็กไม่ได้")).toBeHidden();
	expect(startup.slice(n)).toEqual(["GET /api/tags"]);
});

test("D4 · expired preview checks only the remaining batches and reload skips committed groups", async ({
	page,
}, info) => {
	const { items, startup } = await fixture(page);
	const data = Array.from({ length: 21 }, (_, id) => ({
		...items[1],
		original_url: "https://example.test/" + id,
		note: "ก".repeat(1500),
	}));
	const file = {
		name: "synthetic.json",
		mimeType: "application/json",
		buffer: Buffer.from(JSON.stringify({ version: 1, items: data })),
	};
	const saved = new Set<string>();
	const calls: string[] = [];
	let expire = true,
		disconnect = true,
		sessionExpired = false;
	await page.route("**/api/import", async (route) => {
		const request = route.request();
		const { items, commit } = request.postDataJSON() as {
			items: Item[];
			commit: boolean;
		};
		const first = items[0].original_url.split("/").at(-1);
		calls.push((commit ? "write" : "check") + first);
		if (commit && first === "10" && expire) {
			expire = false;
			return route.fulfill({ status: 409, json: {} });
		}
		if (commit && first === "20" && disconnect) {
			disconnect = false;
			return route.abort();
		}
		if (sessionExpired) return route.fulfill({ status: 401, json: {} });
		const fresh = items.filter((i) => !saved.has(i.original_url));
		if (commit) for (const item of fresh) saved.add(item.original_url);
		return route.fulfill({ json: { added: fresh.length } });
	});
	async function choose() {
		await page
			.getByRole("button", { name: "ตั้งค่า", exact: true })
			.first()
			.click();
		await page.locator("input[type=file]").setInputFiles(file);
	}
	await choose();
	const n = startup.length;
	const confirm = page.getByRole("button", { name: "ยืนยันนำเข้า" });
	await confirm.click();
	await expect(page.getByText(/ตรวจส่วนที่เหลือใหม่แล้ว/)).toBeVisible({
		timeout: 3000,
	});
	expect(calls).toEqual([
		"check0",
		"check10",
		"check20",
		"write0",
		"write10",
		"check10",
		"check20",
	]);
	expect(saved.size).toBe(10);
	await page.screenshot({ path: info.outputPath("import-confirm.png") });
	await confirm.click();
	await expect(page.getByText(/ดำเนินการไม่สำเร็จ/)).toBeVisible();
	expect(saved.size).toBe(20);
	expect(startup.slice(n)).not.toContain("GET /api/bookmarks");
	sessionExpired = true;
	await page.getByRole("button", { name: "ทำต่อ", exact: true }).click();
	await expect(page.getByText(/เซสชันหมดอายุ/)).toBeVisible();
	await expect(page.getByText(/เลือกไฟล์เดิม/)).toBeVisible();
	await expect(page.locator("input[type=file]")).toHaveCount(0);
	expect(saved.size).toBe(20);
	await page.screenshot({ path: info.outputPath("import-expired.png") });
	sessionExpired = false;
	await page.reload();
	await choose();
	await expect(page.getByText(/ใหม่ 1 · ซ้ำ 20/)).toBeVisible();
	expect(saved.size).toBe(20);
	await confirm.click();
	await expect(page.getByText("นำเข้าสำเร็จ")).toBeVisible();
	expect(calls.slice(-4)).toEqual(["check0", "check10", "check20", "write20"]);
	expect(saved.size).toBe(21);
});

test("D4 · oversized verified export offers each file for separate download", async ({
	page,
}, info) => {
	const { items, manifest } = await fixture(page);
	// Simulate a boundary between two verified server parts.
	const extra =
		16_000_001 -
		Buffer.byteLength(
			JSON.stringify({
				version: 1,
				items,
				manifest: { ...manifest, padding: "" },
			}),
		);
	Object.assign(manifest, {
		padding: "ท".repeat(Math.floor(extra / 3)) + "x".repeat(extra % 3),
	});
	await page.getByRole("button", { name: "ตั้งค่า", exact: true }).first().click();
	await page.getByRole("button", { name: "ส่งออก JSON" }).click();
	await expect(page.getByText(/ดาวน์โหลดให้ครบ 2 ไฟล์/)).toBeVisible({
		timeout: 15000,
	});
	await page.screenshot({ path: info.outputPath("split-export.png") });
	const restored: Item[] = [];
	for (const number of [1, 2]) {
		const pending = page.waitForEvent("download");
		await page
			.getByRole("button", { name: `ดาวน์โหลดส่วนที่ ${number} จาก 2` })
			.click();
		const file = await pending;
		expect(file.suggestedFilename()).toBe(`mindcache-${number}-of-2.json`);
		const bytes = await readFile(await file.path());
		expect(bytes.length).toBeLessThanOrEqual(16_000_000);
		restored.push(...JSON.parse(bytes.toString()).items);
	}
	expect(restored).toEqual(items);
});

test("a card opens its link, edits from its own button and explains the page", async ({
	page,
}) => {
	const { opens, patches, unexpected } = await fixture(page, undefined, {
		note: "",
		description: "สรุปวิธีดูแลต้นไม้ในคอนโด",
	});
	const title = bookmarks[1].title;
	const card = page.locator("article").nth(1);
	await expect(card).toContainText("สรุปวิธีดูแลต้นไม้ในคอนโด");
	await expect(card).not.toContainText("https://");
	await card.getByText("สรุปวิธีดูแลต้นไม้ในคอนโด").click();
	await page.evaluate(() => window.dispatchEvent(new Event("messageopened")));
	await expect(page.locator("html")).toHaveAttribute(
		"data-opened",
		bookmarks[1].original_url,
	);
	await expect.poll(() => opens).toEqual([2]);
	await expect(page.getByRole("dialog")).toBeHidden();
	await card.getByRole("button", { name: "แก้ไข " + title }).click();
	await expect(page.getByRole("dialog")).toContainText(
		"จากข้อมูลหน้าเว็บ · สรุปวิธีดูแลต้นไม้ในคอนโด",
	);
	await page.keyboard.press("Escape");
	// A text entry has no link, so both controls lead to its details.
	const text = page.locator("article").first();
	await expect(text.getByRole("link")).toHaveCount(0);
	await text.getByRole("button", { name: bookmarks[0].title, exact: true }).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	expect(patches).toEqual([]);
	expect(unexpected).toEqual([]);
});
