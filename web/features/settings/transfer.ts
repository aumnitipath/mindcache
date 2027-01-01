import type { Item } from "../../../shared/bookmarks";

export const maxBackupBytes = 16_000_000;
export const envelope = (items: Item[], commit: boolean) => ({
	items,
	version: 1,
	commit,
});

export function importGroups(items: Item[]) {
	const encoder = new TextEncoder();
	const size = (value: unknown) =>
		encoder.encode(JSON.stringify(value)).byteLength;
	// false takes one more byte than true. Count the empty array and add separators.
	const overhead = size(envelope([], false));
	const groups: Item[][] = [];
	let group: Item[] = [];
	let bytes = overhead,
		levels = 0;
	for (const item of items) {
		const length = size(item);
		if (length + overhead > 131072 || item.path.length > 30)
			throw Error("Oversized item");
		if (
			group.length === 10 ||
			levels + item.path.length > 30 ||
			bytes + length + (group.length ? 1 : 0) > 131072
		) {
			groups.push(group);
			group = [];
			bytes = overhead;
			levels = 0;
		}
		bytes += length + (group.length ? 1 : 0);
		levels += item.path.length;
		group.push(item);
	}
	if (group.length) groups.push(group);
	return groups;
}

export type Manifest = {
	run: string;
	parts: number;
	items: number;
	checksums: string[];
};

// Keep complete server parts together. The manifest describes the whole run.
// No download is offered until all checksums and the final manifest agree.
export function backupFiles(parts: Blob[], manifest: Manifest) {
	const prefix = '{"version":1,"items":[';
	const suffix = new Blob(['],"manifest":', JSON.stringify(manifest), "}"]);
	const overhead = prefix.length + suffix.size;
	const files: Blob[] = [];
	let chunks: BlobPart[] = [];
	let bytes = overhead;
	function flush() {
		files.push(
			new Blob([prefix, ...chunks, suffix], { type: "application/json" }),
		);
		chunks = [];
		bytes = overhead;
	}
	if (overhead > maxBackupBytes) return [];
	for (const part of parts) {
		if (overhead + part.size > maxBackupBytes) return [];
		if (bytes + part.size + (chunks.length ? 1 : 0) > maxBackupBytes) flush();
		if (chunks.length) {
			chunks.push(",");
			bytes++;
		}
		chunks.push(part);
		bytes += part.size;
	}
	flush();
	return files;
}
