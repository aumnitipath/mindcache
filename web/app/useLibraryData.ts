import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { Folder as FolderRow, Row } from "../../shared/bookmarks";
import type { Stats } from "../features/dashboard/Dashboard";
import { api } from "../services/client";

export function useLibraryData({
	view,
	page,
	query,
	revision,
	setSelected,
	setError,
}: {
	view: string;
	page: number;
	query: string;
	revision: number;
	setSelected: Dispatch<SetStateAction<number[]>>;
	setError: Dispatch<SetStateAction<string>>;
}) {
	const [rows, setRows] = useState<Row[]>([]),
		[folders, setFolders] = useState<FolderRow[]>([]),
		[tags, setTags] = useState<string[]>([]),
		[stats, setStats] = useState<Stats>(),
		[loading, setLoading] = useState(true);
	const folder = folders.find(
		(f) =>
			view === "folder:" + f.id ||
			(view === "inbox" && f.name === "Inbox" && !f.parent_id),
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: revision invalidates cached results after a write or manual refresh.
	useEffect(() => {
		let live = true;

		Promise.all([
			api<FolderRow[]>("folders"),
			api<{ name: string }[]>("tags"),
			api<Stats>("stats"),
		])
			.then(([fs, ts, s]) => {
				if (live) {
					setFolders(fs);
					setTags(ts.map((t) => t.name));
					setStats(s);
				}
			})
			.catch(() => setError("โหลดเมนูไม่ได้"));
		return () => {
			live = false;
		};
	}, [revision, setError]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: revision triggers a refresh after edits.
	useEffect(() => {
		let live = true;
		setLoading(true);
		setSelected([]);
		const params = new URLSearchParams({ view, page: String(page), q: query });
		if (folder) params.set("folder", String(folder.id));
		if (view.startsWith("tag:")) params.set("tag", view.slice(4));
		const timer = setTimeout(
			async () => {
				try {
					const items =
						view === "inbox" && !folder
							? []
							: await api<Row[]>("bookmarks?" + params);
					if (live) setRows(items);
				} catch {
					if (live) setError("โหลดรายการไม่ได้");
				} finally {
					if (live) setLoading(false);
				}
			},
			query ? 250 : 0,
		);
		return () => {
			live = false;
			clearTimeout(timer);
		};
	}, [view, folder, page, query, revision, setSelected, setError]);
	return { rows, folders, folder, tags, stats, loading };
}
