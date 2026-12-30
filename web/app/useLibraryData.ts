import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { Folder as FolderRow, Row } from "../../shared/bookmarks";
import type { Stats } from "../features/dashboard/Dashboard";
import { api } from "../services/client";

type Page = { items: Row[]; nextCursor: string | null; hasMore: boolean };

export function useLibraryData({
	view,
	query,
	revision,
	setSelected,
	setError,
}: {
	view: string;
	query: string;
	revision: number;
	setSelected: Dispatch<SetStateAction<number[]>>;
	setError: Dispatch<SetStateAction<string>>;
}) {
	const [rows, setRows] = useState<Row[]>([]),
		[cursors, setCursors] = useState<string[]>([]),
		[nextCursor, setNextCursor] = useState<string | null>(null),
		[folders, setFolders] = useState<FolderRow[]>([]),
		[tags, setTags] = useState<string[]>([]),
		[stats, setStats] = useState<Stats>(),
		[loading, setLoading] = useState(true);
	const cursor = cursors.at(-1);
	function resetPage() {
		setCursors([]);
		setSelected([]);
	}
	function changePage(direction: "next" | "previous") {
		if (loading || (direction === "next" && !nextCursor)) return;
		setCursors(
			direction === "next" && nextCursor
				? [...cursors, nextCursor]
				: cursors.slice(0, -1),
		);
		setSelected([]);
	}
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
		setNextCursor(null);
		const params = new URLSearchParams({ view, paged: "1", q: query });
		if (cursor) params.set("cursor", cursor);
		if (folder) params.set("folder", String(folder.id));
		if (view.startsWith("tag:")) params.set("tag", view.slice(4));
		const timer = setTimeout(
			async () => {
				try {
					const result =
						view === "inbox" && !folder
							? { items: [], hasMore: false, nextCursor: null }
							: await api<Page>("bookmarks?" + params);
					if (!live) return;
					if (!result.items.length && cursor) {
						setCursors((current) => current.slice(0, -1));
						return;
					}
					setRows(result.items);
					setNextCursor(result.hasMore ? result.nextCursor : null);
					setSelected((selected) =>
						selected.filter((id) => result.items.some((row) => row.id === id)),
					);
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
	}, [view, folder, cursor, query, revision, setSelected, setError]);
	return {
		rows,
		folders,
		folder,
		tags,
		stats,
		loading,
		page: cursors.length + 1,
		hasMore: !!nextCursor,
		changePage,
		resetPage,
	};
}
