import { useEffect, useRef, useState } from "react";
import { LayoutGrid, List, Plus, Undo2, X } from "lucide-react";
import type { Folder, Patch, Row } from "../../shared/bookmarks";
import { Sheet } from "../components/Sheet";
import { AddSheet } from "../features/bookmarks/AddSheet";
import { BookmarkList } from "../features/bookmarks/BookmarkList";
import { ReadingList } from "../features/bookmarks/ReadingList";
import { BulkBar } from "../features/bookmarks/BulkBar";
import { EditSheet } from "../features/bookmarks/EditSheet";
import { useBookmarkActions } from "../features/bookmarks/useBookmarkActions";
import { SearchBar } from "../features/search/SearchBar";
import { ViewFilters } from "../features/search/ViewFilters";
import { api } from "../services/client";
import {
	BottomNav,
	Brand,
	LibraryNavigation,
	pages,
} from "./LibraryNavigation";
import { SecondaryPage } from "./SecondaryPage";
import { useLibraryData } from "./useLibraryData";

const layoutKey = "mindcache-layout";
function initialGrid() {
	try {
		const value = localStorage.getItem(layoutKey);
		if (value === "grid" || value === "list") return value === "grid";
	} catch {
		// Some WebViews disable access to storage.
	}
	return window.matchMedia("(min-width: 1024px)").matches;
}

export function LibraryShell() {
	const [view, setView] = useState("library");
	const [query, setQuery] = useState("");
	const [summary, setSummary] = useState(false);
	const [selected, setSelected] = useState<number[]>([]);
	const [grid, setGrid] = useState(initialGrid);
	const [sheet, setSheet] = useState<"navigation" | "add" | Row>();
	const [revision, refresh] = useState(0);
	const [notice, setNotice] = useState("");
	const search = useRef<HTMLInputElement>(null);
	const content = useRef<HTMLElement>(null);

	const secondary = view === "stats" || view === "settings";
	const {
		rows,
		rediscovery,
		folders,
		folder,
		tags,
		byId,
		folderError,
		tagError,
		refreshFolders,
		refreshTags,
		listError,
		loading,
		page,
		hasMore,
		changePage,
		resetPage,
	} = useLibraryData({
		view,
		query,
		summary,
		revision,
		listActive: !secondary,
		setSelected,
	});
	function reload(menu?: "folders" | "tags" | "all") {
		refresh((count) => count + 1);
		if (menu === "folders" || menu === "all") refreshFolders();
		if (menu === "tags" || menu === "all") refreshTags();
	}
	const { busy, error, setError, run, patch, undo, undoItems, dismissUndo } =
		useBookmarkActions(reload);
	const title =
		pages.find(([key]) => key === view)?.[1] ??
		folder?.name ??
		(view.startsWith("tag:") ? "#" + view.slice(4) : "หมวด");

	useEffect(() => {
		function shortcut(event: KeyboardEvent) {
			if (
				event.key !== "/" ||
				event.ctrlKey ||
				event.metaKey ||
				event.altKey ||
				!search.current ||
				document.querySelector("dialog[open]") ||
				(event.target as HTMLElement | null)?.closest(
					"input, textarea, select, [contenteditable]",
				)
			)
				return;
			event.preventDefault();
			search.current.focus();
		}
		document.addEventListener("keydown", shortcut);
		return () => document.removeEventListener("keydown", shortcut);
	}, []);

	function scrollTop() {
		content.current?.scrollTo(0, 0);
	}
	function go(next: string, keepQuery = false) {
		setView(next);
		if (!keepQuery) {
			setQuery("");
			setSummary(false);
		}
		setSheet(undefined);
		setError("");
		resetPage();
		scrollTop();
	}
	function setLayout(next: boolean) {
		setGrid(next);
		try {
			localStorage.setItem(layoutKey, next ? "grid" : "list");
		} catch {
			// The current choice still works with storage disabled.
		}
	}
	function retry() {
		setError("");
		reload("all");
	}
	function openAdd() {
		setError("");
		setNotice("");
		setSheet("add");
	}
	async function update(items: Row[], data: Patch, bulk = false) {
		if (loading) return;
		if (await patch(items, data, bulk)) {
			setNotice("");
			if (bulk) setSelected([]);
			if (typeof sheet === "object") setSheet(undefined);
		}
	}
	function folderPath(value: Folder): string {
		const parent = value.parent_id ? byId.get(value.parent_id) : undefined;
		return parent ? folderPath(parent) + " / " + value.name : value.name;
	}

	const editing = typeof sheet === "object" ? sheet : undefined;
	const chosen = rows.filter((row) => selected.includes(row.id));
	const folderOptions = folders.map((value) => (
		<option value={value.id} key={value.id}>
			{folderPath(value)}
		</option>
	));
	// Retain the selected option's key while the menu is loading.
	const editOptions =
		editing && !byId.has(editing.folder_id)
			? [
					<option key={editing.folder_id} value={editing.folder_id}>
						{editing.folder}
					</option>,
					...folderOptions,
				]
			: folderOptions;
	const navigation = (
		<LibraryNavigation
			view={view}
			folders={folders}
			folderId={folder?.id}
			tags={tags}
			go={go}
			addFolder={() => {
				if (busy) return;
				const name = prompt("ชื่อหมวดใหม่");
				if (name)
					void run(async () => {
						await api("folders", "POST", { name, parent_id: folder?.id });
					}, "folders");
			}}
			move={(id, destination) => {
				const row = rows.find((item) => item.id === id);
				if (row && !row.deleted_at && !loading && row.folder_id !== destination)
					void update([row], { folder_id: destination });
			}}
		/>
	);
	const clearFilters = () => go("library");
	const hasFilters = view !== "library" || !!query.trim();
	return (
		<div className="layout">
			<aside className="sidebar">
				<Brand />
				{navigation}
			</aside>
			<main ref={content}>
				<div className="mobile mobile-brand">
					<Brand />
				</div>
				<header
					className={
						secondary ? "workspace-header" : "workspace-header library-header"
					}
				>
					<div className="workspace-heading">
						<h1>{title}</h1>
						<button
							type="button"
							className="primary desktop desktop-add"
							aria-haspopup="dialog"
							onClick={openAdd}
						>
							<Plus aria-hidden="true" />
							เพิ่มลิงก์
						</button>
					</div>
					{!secondary && (
						<>
							<SearchBar
								search={search}
								query={query}
								onQuery={(value) => {
									setQuery(value);
									if (!value.trim()) setSummary(false);
									resetPage();
									scrollTop();
								}}
								onRefresh={retry}
							/>
							<ViewFilters
								view={view}
								onView={(next) => go(next, true)}
								onFolders={() => setSheet("navigation")}
							/>
						</>
					)}
				</header>
				<ReadingList items={rediscovery} />
				{!secondary && (
					<div className="library-toolbar">
						<h2>{query.trim() ? "ผลการค้นหา" : "ล่าสุด"}</h2>
						{query.trim() && (
							<label className="summary-search">
								<input
									type="checkbox"
									checked={summary}
									onChange={(event) => {
										setSummary(event.target.checked);
										resetPage();
										scrollTop();
									}}
								/>
								ค้นในสรุปด้วย
							</label>
						)}
						<fieldset className="switch" aria-label="รูปแบบรายการ">
							<button
								type="button"
								className="icon"
								aria-label="รายการ"
								aria-pressed={!grid}
								onClick={() => setLayout(false)}
							>
								<List aria-hidden="true" />
							</button>
							<button
								type="button"
								className="icon"
								aria-label="ตาราง"
								aria-pressed={grid}
								onClick={() => setLayout(true)}
							>
								<LayoutGrid aria-hidden="true" />
							</button>
						</fieldset>
					</div>
				)}
				{!sheet && error && (
					<p role="alert" className="feedback">
						{error}
					</p>
				)}
				{folderError && (
					<div className="feedback">
						<p role="alert">โหลดหมวดไม่ได้</p>
						<button type="button" onClick={refreshFolders}>
							โหลดหมวดใหม่
						</button>
					</div>
				)}
				{tagError && (
					<div className="feedback">
						<p role="alert">โหลดแท็กไม่ได้</p>
						<button type="button" onClick={refreshTags}>
							โหลดแท็กใหม่
						</button>
					</div>
				)}
				{notice && (
					<p role="status" className="feedback">
						{notice}
					</p>
				)}
				{secondary ? (
					<SecondaryPage
						view={view}
						revision={revision}
						reload={() => reload(view === "settings" ? "all" : undefined)}
					/>
				) : (
					<>
						{folder && (
							<label className="folder-parent">
								ย้ายหมวดไป
								<select
									value={folder.parent_id ?? 0}
									disabled={busy}
									onChange={(event) => {
										const parent_id = Number(event.target.value) || null;
										void run(async () => {
											await api("folders/" + folder.id, "PATCH", {
												version: folder.version,
												parent_id,
											});
										}, "folders");
									}}
								>
									<option value="0">ระดับบนสุด</option>
									{folderOptions}
								</select>
							</label>
						)}
						{chosen.length > 0 && (
							<BulkBar
								chosen={chosen}
								options={folderOptions}
								busy={busy || loading}
								patch={(items, data) => void update(items, data, true)}
								view={view}
							/>
						)}
						<BookmarkList
							loading={loading}
							error={listError || (view === "inbox" && folderError && !folder)}
							rows={rows}
							hasFilters={hasFilters}
							grid={grid}
							busy={busy}
							selected={selected}
							onSelect={(id, checked) =>
								setSelected((previous) =>
									checked
										? [...previous, id]
										: previous.filter((value) => value !== id),
								)
							}
							onEdit={(row) => {
								setError("");
								setSheet(row);
							}}
							patch={(items, data) => void update(items, data)}
							page={page}
							hasMore={hasMore}
							changePage={(direction) => {
								changePage(direction);
								scrollTop();
							}}
							retry={
								view === "inbox" && folderError
									? refreshFolders
									: () => reload()
							}
							clearFilters={clearFilters}
							onAdd={openAdd}
						/>
					</>
				)}
			</main>
			{undoItems.length > 0 && (
				<div className="notice">
					<span role="status">ย้าย {undoItems.length} รายการลงถังขยะแล้ว</span>
					<button
						type="button"
						disabled={busy}
						onClick={() =>
							void undo().then((restored) => {
								if (restored) setNotice("กู้คืนแล้ว");
							})
						}
					>
						<Undo2 aria-hidden="true" />
						เลิกทำ
					</button>
					<button
						type="button"
						className="icon"
						aria-label="ปิดการแจ้งเตือน"
						onClick={dismissUndo}
					>
						<X aria-hidden="true" />
					</button>
				</div>
			)}
			<BottomNav
				view={view}
				go={go}
				onFolders={() => setSheet("navigation")}
				onAdd={openAdd}
			/>
			{sheet === "navigation" && (
				<Sheet title="หมวดและมุมมอง" onClose={() => setSheet(undefined)}>
					<div className="sheet-body">
						{error && <p role="alert">{error}</p>}
						{navigation}
					</div>
				</Sheet>
			)}
			{sheet === "add" && (
				<AddSheet
					onClose={() => setSheet(undefined)}
					onAdded={() => {
						go("library");
						reload("folders");
						setNotice("บันทึกลิงก์แล้ว");
					}}
				/>
			)}
			{editing && (
				<EditSheet
					key={editing.id}
					editing={editing}
					error={error}
					busy={busy}
					options={editOptions}
					onClose={() => setSheet(undefined)}
					patch={(items, data) => void update(items, data)}
				/>
			)}
		</div>
	);
}
