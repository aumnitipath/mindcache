import {
	useMemo,
	useEffect,
	useState,
	type Dispatch,
	type SetStateAction,
} from "react";
import type { Folder, Rediscovery, Row } from "../../shared/bookmarks";
import { api } from "../services/client";

type Page = {
	items: Row[];
	nextCursor: string | null;
	hasMore: boolean;
	rediscovery?: Rediscovery[];
};

function useMenu<T>(path: "folders" | "tags") {
	const [values, setValues] = useState<T[]>();
	const [error, setError] = useState(false);
	const [revision, refresh] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a mutation or retry invalidates only this menu.
	useEffect(() => {
		let live = true;
		const controller = new AbortController();
		setError(false);
		api<T[]>(path, "GET", undefined, controller.signal)
			.then((rows) => {
				if (live) setValues(rows);
			})
			.catch(() => {
				if (live) setError(true);
			});
		return () => {
			live = false;
			controller.abort();
		};
	}, [path, revision]);
	return { values, error, reload: () => refresh((n) => n + 1) };
}

export function useLibraryData({
	view,
	query,
	summary,
	revision,
	listActive,
	setSelected,
}: {
	view: string;
	query: string;
	summary: boolean;
	revision: number;
	listActive: boolean;
	setSelected: Dispatch<SetStateAction<number[]>>;
}) {
	const [cursors, setCursors] = useState<string[]>([]);
	const folderMenu = useMenu<Folder>("folders");
	const tagMenu = useMenu<{ name: string }>("tags");
	const folders = folderMenu.values ?? [];
	const byId = useMemo(
		() => new Map(folderMenu.values?.map((f) => [f.id, f])),
		[folderMenu.values],
	);
	const [result, setResult] = useState<{
		key: string;
		revision: number;
		page: Page | null;
	}>();

	const cursor = cursors.at(-1);
	// Folder IDs in the view are usable even before the menu request completes.
	const folderId = view.startsWith("folder:")
		? Number(view.slice(7))
		: view === "inbox"
			? folders.find((f) => f.name === "Inbox" && !f.parent_id)?.id
			: undefined;
	const waitingForInbox = view === "inbox" && !folderMenu.values;
	const folder = folderId ? byId.get(folderId) : undefined;
	const key = JSON.stringify([view, query, summary, cursor, folderId]);
	const current = result?.key === key ? result.page : undefined;
	const loading = result?.key !== key || result.revision !== revision;
	const listError = !loading && current === null;
	const nextCursor = current?.hasMore && current.nextCursor;

	function resetPage() {
		setCursors([]);
		setSelected([]);
	}
	function changePage(direction: "next" | "previous") {
		if (loading || (direction === "next" && !nextCursor)) return;
		setCursors((next) =>
			direction === "next" && nextCursor
				? [...next, nextCursor]
				: next.slice(0, -1),
		);
		setSelected([]);
	}

	useEffect(() => {
		if (!listActive || waitingForInbox) return;
		let live = true;
		const controller = new AbortController();
		const params = new URLSearchParams({ view, paged: "1", q: query });
		if (view === "library" && !query.trim() && !cursor)
			params.set("rediscovery", "1");
		if (summary) params.set("summary", "1");
		if (cursor) params.set("cursor", cursor);
		if (folderId) params.set("folder", String(folderId));
		if (view.startsWith("tag:")) params.set("tag", view.slice(4));
		const timer = setTimeout(
			async () => {
				try {
					const page =
						view === "inbox" && !folderId
							? { items: [], hasMore: false, nextCursor: null }
							: await api<Page>(
									"bookmarks?" + params,
									"GET",
									undefined,
									controller.signal,
								);
					if (!live) return;
					if (!page.items.length && cursor) {
						setCursors((values) => values.slice(0, -1));
						return;
					}
					setResult({ key, revision, page });
					setSelected((selected) =>
						selected.filter((id) => page.items.some((row) => row.id === id)),
					);
				} catch {
					if (live) setResult({ key, revision, page: null });
				}
			},
			query ? 250 : 0,
		);
		return () => {
			live = false;
			clearTimeout(timer);
			controller.abort();
		};
	}, [
		listActive,
		view,
		folderId,
		waitingForInbox,
		cursor,
		query,
		summary,
		key,
		revision,
		setSelected,
	]);
	return {
		rediscovery: loading ? [] : (current?.rediscovery ?? []),
		rows: listError ? [] : (current?.items ?? []),
		listError,
		folders,
		folder,
		byId,
		tags: tagMenu.values?.map((row) => row.name) ?? [],
		folderError: folderMenu.error,
		tagError: tagMenu.error,
		refreshFolders: folderMenu.reload,
		refreshTags: tagMenu.reload,
		loading,
		page: cursors.length + 1,
		hasMore: !!nextCursor,
		changePage,
		resetPage,
	};
}
