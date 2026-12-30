import type { Row } from "../../../shared/bookmarks";
import { button as btn, type SendBot } from "./transport";
export function card(send: SendBot, r: Row, prefix = "") {
	const b = (t: string, a: string) => btn(t, [a, r.id, r.version].join(":"));
	return send(
		prefix +
			" #" +
			r.id +
			" · " +
			r.title +
			"\n" +
			(r.original_url || "ข้อความ") +
			"\n" +
			r.folder +
			" " +
			r.tags.map((t) => "#" + t).join(" ") +
			"\n" +
			(r.note || (!r.original_url && r.original_content) || "").slice(0, 900) +
			(r.link_status ? "\nตรวจลิงก์ · " + r.link_status : "") +
			(r.summary ? "\nจากข้อมูลหน้าเว็บ · " + r.summary : ""),
		r.deleted_at
			? [[b("กู้คืน", "undo"), b("ลบถาวร", "purge")]]
			: [
					[
						b(r.is_read ? "ยังไม่อ่าน" : "อ่านแล้ว", "read"),
						b(r.favorite ? "เลิกโปรด" : "โปรด", "fav"),
						b("หมวด", "folder"),
					],
					[b("แท็ก", "tags"), b("โน้ต", "note"), b("ชื่อ", "title")],
					[b("เตือน", "remind"), b("แนะนำด้วย AI", "ai"), b("ลบ", "delete")],
				],
	);
}
