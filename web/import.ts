import { parse, type DefaultTreeAdapterMap } from "parse5";
import { normalize, type Item } from "../shared/bookmarks";
import { canonical, url } from "../shared/url";
type Node = DefaultTreeAdapterMap["node"];
function text(node: Node): string {
	return "value" in node
		? node.value
		: "childNodes" in node
			? node.childNodes.map(text).join("")
			: "";
}
export function readImport(data: string) {
	const items: Item[] = [],
		seen = new Set<string>();
	let invalid = 0,
		duplicates = 0;
	function add(i: Item) {
		try {
			const checked = normalize(i);
			const key = canonical(checked.original_url);
			if (seen.has(key)) {
				duplicates++;
				return;
			}
			seen.add(key);
			items.push(checked);
		} catch {
			invalid++;
		}
	}
	if (data.trimStart().startsWith("{")) {
		const json = JSON.parse(data);
		if (json.version !== 1 || !Array.isArray(json.items)) throw Error("format");
		for (const i of json.items) add(i);
	} else {
		let folder = "";
		function walk(node: Node, path: string[]) {
			if ("tagName" in node) {
				if (["script", "style", "template"].includes(node.tagName)) return;
				if (node.tagName === "h3") folder = text(node).trim().slice(0, 80);
				if (node.tagName === "dl" && folder) {
					path = [...path, folder];
					folder = "";
				}
				if (node.tagName === "a") {
					const raw = node.attrs.find((a) => a.name === "href")?.value ?? "";
					try {
						add({
							original_url: raw,
							title: text(node).trim().slice(0, 250) || url(raw).hostname,
							path: path.length ? path : ["Inbox"],
							note: "",
							tags: [],
							favorite: 0,
							is_read: 0,
							summary: null,
							created_at: Date.now(),
							deleted_at: null,
						});
					} catch {
						invalid++;
					}
				}
			}
			if ("childNodes" in node)
				for (const child of node.childNodes) walk(child, path);
		}
		walk(parse(data), []);
	}
	return { items, invalid, duplicates };
}
