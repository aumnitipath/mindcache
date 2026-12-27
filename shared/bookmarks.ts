import { positive, str, valid } from "./validation";
import { canonical, url } from "./url";

export type Row = {
	source: string;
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
	link_status?: string | null;
};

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
	| "title"
	| "note"
	| "tags"
	| "favorite"
	| "is_read"
	| "created_at"
	| "deleted_at"
	| "summary"
> & { path: string[] };
export function normalize(i: Item) {
	valid(i && Array.isArray(i.path) && i.path.length > 0 && i.path.length <= 12);
	canonical(i.original_url);
	valid([0, 1].includes(i.is_read) && [0, 1].includes(i.favorite));
	valid(i.deleted_at === null || positive(i.deleted_at));
	return {
		...i,
		title: str(i.title, 250) || url(i.original_url).hostname,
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
