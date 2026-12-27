import { canonical, url } from "../shared/url";
export type Message = {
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
	const urls: string[] = [];
	const add = (s: string) => {
		try {
			canonical(s);
			urls.push(s);
		} catch {}
	};
	for (const ent of [...(m.entities ?? m.caption_entities ?? [])].sort(
		(a, b) => b.offset - a.offset,
	)) {
		if (!["url", "text_link"].includes(ent.type)) continue;
		const end = ent.offset + ent.length;
		add(ent.url ?? text.slice(ent.offset, end));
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
