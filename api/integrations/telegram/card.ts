import type { Folder, Row } from "../../../shared/bookmarks";
import { quickFolders } from "../../modules/folders/tree";
import { url } from "../../../shared/url";
import {
	button as btn,
	canLink,
	Delivery,
	type SendBot,
	truncate,
} from "./transport";

function original(raw: string) {
	try {
		return url(raw);
	} catch {
		return undefined;
	}
}

const displayedUrl =
	/https?:\/\/\S+|(?<![\p{L}\p{N}._@/-])(?:\/\/[^\s/?#]+|(?:[\p{L}\p{N}-]+\.)+[\p{L}\p{N}-]+(?::\d+)?)(?:\/[^\s?#]*)?[?#]\S+/giu;

export function displayText(value: string) {
	return value
		.replace(displayedUrl, (raw) => {
			const absolute = /^https?:\/\//i.test(raw)
				? raw
				: raw.startsWith("//")
					? "https:" + raw
					: "https://" + raw;
			return original(absolute)?.hostname ?? "[ลิงก์]";
		})
		.trim()
		.replace(/\s+/g, " ");
}

export async function card(
	send: SendBot,
	r: Row,
	prefix = "",
	options: {
		messageId?: number;
		menu?: "more" | "back";
		showAI?: boolean;
		folders?: Pick<Folder, "id" | "name">[];
	} = {},
) {
	const link = r.original_url ? original(r.original_url) : undefined;
	const host = link?.hostname;
	const title =
		displayText(r.title) || host || (r.original_url ? "บุ๊กมาร์ก" : "ข้อความ");
	const folder = displayText(r.folder);
	const note = displayText(r.note);
	const summary = displayText(r.summary || r.description || "");
	const excerpt =
		note ||
		(!r.original_url ? displayText(r.original_content ?? "") : "") ||
		(summary ? "จากข้อมูลหน้าเว็บ · " + summary : "");
	const tags = r.tags
		.slice(0, 3)
		.map((t) => "#" + truncate(displayText(t), 25));
	if (r.tags.length > 3) tags.push("+" + (r.tags.length - 3));
	const text = [
		[
			prefix,
			"#" + r.id,
			r.deleted_at ? "อยู่ในถังขยะ" : r.is_read ? "อ่านแล้ว" : "ยังไม่อ่าน",
		]
			.filter(Boolean)
			.join(" · "),
		truncate(title, 160),
		[host !== title && host, folder && truncate(folder, 90)]
			.filter(Boolean)
			.join(" · "),
		tags.join(" "),
		excerpt !== title && excerpt !== folder && truncate(excerpt, 240),
		r.link_status && "ตรวจลิงก์ · " + displayText(r.link_status),
		!r.deleted_at && host === title && "ตั้งชื่อได้จากเมนูเพิ่มเติม",
	]
		.filter(Boolean)
		.join("\n");

	const b = (label: string, action: string, ...extra: number[]) =>
		btn(label, [action, r.id, r.version, ...extra].join(":"));
	const shown = new Set(options.folders?.map((f) => f.name.toLowerCase()));
	const moves = options.folders
		? [
				...options.folders.map((f) =>
					b("📁 " + truncate(displayText(f.name), 24), "move", f.id),
				),
				...quickFolders.flatMap(([icon, name], i) =>
					shown.has(name.toLowerCase())
						? []
						: [b(icon + " " + name, "quick", i + 1)],
				),
			]
		: [];
	const keys = r.deleted_at
		? [[b("กู้คืน", "undo"), b("ลบถาวร", "purge")]]
		: options.menu === "more"
			? [
					[b("เตือน", "remind"), b("หมวด", "folder"), b("แท็ก", "tags")],
					[b("โน้ต", "note"), b(host === title ? "ตั้งชื่อ" : "เปลี่ยนชื่อ", "title")],
					...(options.showAI ? [[b("แนะนำด้วย AI", "ai")]] : []),
					[b("ลบ", "delete"), b("ย้อนกลับ", "back")],
				]
			: [
					[
						...(link && canLink(r.original_url)
							? [{ text: "เปิดต้นฉบับ", url: r.original_url }]
							: []),
						b(r.favorite ? "★ เลิกโปรด" : "☆ โปรด", "fav"),
					],
					[
						b(r.is_read ? "ยังไม่อ่าน" : "อ่านแล้ว", "read"),
						b("••• เพิ่มเติม", "more"),
					],
					...Array.from({ length: Math.ceil(moves.length / 3) }, (_, i) =>
						moves.slice(i * 3, i * 3 + 3),
					),
				];
	if (options.messageId) {
		try {
			return await send(text, keys, undefined, undefined, {
				messageId: options.messageId,
				markupOnly: Boolean(options.menu),
			});
		} catch (err) {
			if (!(err instanceof Delivery) || err.message !== "uneditable") throw err;
		}
	}
	return send(text, keys);
}
