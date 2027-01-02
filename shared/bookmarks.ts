import { positive, str, valid } from "./validation";
import { canonical, url } from "./url";

export type Row = {
	source: string;
	capture_source?: "ios_shortcut" | null;
	original_content?: string | null;
	id: number;
	original_url: string;
	title: string;
	folder: string;
	folder_id: number;
	note: string;
	tags: string[];
	favorite: number;
	is_read: number;
	version: number;
	deleted_at: number | null;
	created_at: number;
	summary: string | null;
	description?: string | null;
	link_status?: string | null;
};

type Preview = Pick<Row, "id" | "title" | "original_url" | "original_content">;
export type Related = Preview & { reason: string };
export type Rediscovery = Preview & Pick<Row, "created_at">;

export type Folder = {
	id: number;
	parent_id: number | null;
	name: string;
	version: number;
};

export type Patch = Partial<
	Pick<
		Row,
		| "title"
		| "note"
		| "tags"
		| "folder_id"
		| "favorite"
		| "is_read"
		| "deleted_at"
		| "summary"
	>
>;

export function cleanTags(v: string[]) {
	valid(Array.isArray(v) && v.length <= 20);
	return [...new Set(v.map((t) => str(t, 40)).filter(Boolean))];
}

export type Item = Pick<
	Row,
	| "original_url"
	| "capture_source"
	| "original_content"
	| "title"
	| "note"
	| "tags"
	| "favorite"
	| "is_read"
	| "created_at"
	| "deleted_at"
	| "summary"
> & { path: string[] };
export function itemKey(i: Item) {
	if (i.original_url !== "") return canonical(i.original_url);
	const text = i.original_content?.trim();
	valid(i.capture_source === "ios_shortcut" && text);
	return "text:" + text;
}
export function normalize(i: Item) {
	valid(i && Array.isArray(i.path) && i.path.length > 0 && i.path.length <= 12);
	if (i.capture_source != null || i.original_content != null) {
		valid(i.capture_source === "ios_shortcut" && str(i.original_content, 4096));
	}
	itemKey(i);
	valid([0, 1].includes(i.is_read) && [0, 1].includes(i.favorite));
	valid(i.deleted_at === null || positive(i.deleted_at));
	return {
		...i,
		title:
			str(i.title, 250) ||
			(i.original_url ? url(i.original_url).hostname.slice(0, 250) : "ข้อความ"),
		note: str(i.note, 1500),
		summary: str(i.summary ?? "", 250),
		tags: cleanTags(i.tags),
		created_at: positive(i.created_at),
		path: i.path.map((n) => {
			const name = str(n, 80);
			valid(name);
			return name;
		}),
	};
}
