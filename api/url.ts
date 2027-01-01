import { canonical, url } from "../shared/url";
export type Message = {
	message_id?: number;
	text?: string;
	caption?: string;
	entities?: Entity[];
	caption_entities?: Entity[];
	chat?: { id: number; type: string };
	from?: { id: number };
};
type Entity = { type: string; offset: number; length: number; url?: string };
export function parse(m: Message) {
	let text = m.text ?? m.caption ?? "";
	let noteText = text;
	const urls: string[] = [];
	let rejected = 0;
	let startsWithLink = /^\s*https?:\/\//i.test(text);
	const add = (s: string) => {
		try {
			canonical(s);
			urls.push(s);
		} catch {
			rejected++;
		}
	};
	for (const ent of [...(m.entities ?? m.caption_entities ?? [])].sort(
		(a, b) => b.offset - a.offset,
	)) {
		if (!["url", "text_link"].includes(ent.type)) continue;
		if (!text.slice(0, ent.offset).trim()) startsWithLink = true;
		const end = ent.offset + ent.length;
		const label = text.slice(ent.offset, end);
		add(ent.url ?? label);
		if (ent.type === "text_link" && ent.url && ent.url !== label)
			noteText =
				noteText.slice(0, end) + " (" + ent.url + ")" + noteText.slice(end);
		text = text.slice(0, ent.offset) + " " + text.slice(end);
	}
	urls.reverse();
	const tags = new Set<string>();
	const note = text
		.replace(/https?:\/\/[^\s<>"]+/gi, (s) => {
			add(s.replace(/[.,!]+$/, ""));
			return " ";
		})
		.replace(/#([\p{L}\p{M}\p{N}_-]+)/gu, (_, t: string) => {
			tags.add(t.slice(0, 40));
			return "";
		})
		.trim()
		.slice(0, 1500);
	return {
		rejected,
		startsWithLink,
		noteText: noteText.trim(),
		urls: urls.slice(0, 5),
		note,
		tags: [...tags].slice(0, 20),
		skipped: Math.max(0, urls.length - 5),
	};
}
export const categories = [
	"Inbox",
	"Development",
	"Learning",
	"News",
	"Design",
];
export function rule(raw: string, title = "") {
	const host = url(raw).hostname;
	if (
		["github.com", "gitlab.com"].includes(host) ||
		/typescript|programming/i.test(title)
	)
		return "Development";
	if (/tutorial|เรียน/i.test(title)) return "Learning";
	if (/ข่าว|news/i.test(title)) return "News";
	return "Inbox";
}
