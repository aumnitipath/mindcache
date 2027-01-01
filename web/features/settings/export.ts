import type { Item } from "../../../shared/bookmarks";
import { api } from "../../services/client";

import { backupFiles, type Manifest } from "./transfer";
type Part = {
	run: string;
	part: number;
	version: 1;
	items: Item[];
	next: number | null;
	checksum: string;
	manifest?: Manifest;
};

async function checksum({ run, part, version, items, next }: Part) {
	const payload = JSON.stringify({ run, part, version, items, next });
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(payload),
	);
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}

export async function exportData(signal: AbortSignal) {
	const parts: Blob[] = [];
	let itemCount = 0;
	const checksums: string[] = [];
	let run = "";
	let part = 1;
	while (true) {
		const path = run
			? "export?run=" + encodeURIComponent(run) + "&part=" + part
			: "export?part=1";
		const data = await api<Part>(path, "GET", undefined, signal);
		if (
			!data.run ||
			(run && data.run !== run) ||
			data.part !== part ||
			data.version !== 1 ||
			!Array.isArray(data.items) ||
			data.items.length > 10 ||
			(data.next !== null && data.next !== part + 1) ||
			(data.items.length === 0 && (part !== 1 || data.next !== null)) ||
			data.checksum !== (await checksum(data))
		)
			throw Error("Invalid export part");
		run = data.run;
		itemCount += data.items.length;
		if (data.items.length)
			parts.push(new Blob([JSON.stringify(data.items).slice(1, -1)]));
		if (data.items.length) checksums.push(data.checksum);
		if (data.next !== null) {
			part = data.next;
			continue;
		}
		const { manifest } = data;
		if (
			!manifest ||
			manifest.run !== run ||
			manifest.parts !== checksums.length ||
			manifest.items !== itemCount ||
			!Array.isArray(manifest.checksums) ||
			manifest.checksums.length !== checksums.length ||
			checksums.some((sum, index) => sum !== manifest.checksums[index])
		)
			throw Error("Invalid export manifest");
		return backupFiles(parts, manifest);
	}
}
