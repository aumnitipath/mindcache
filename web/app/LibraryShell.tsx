import { useEffect, useState, useRef } from "react";
import {
	Bookmark,
	BookmarkCheck,
	ChartColumn,
	Inbox,
	LayoutGrid,
	List,
	Plus,
	Settings2,
	Star,
	Trash2,
	Library,
} from "lucide-react";
import type { Row, Patch, Folder as FolderRow } from "../../shared/bookmarks";
import { BulkBar } from "../features/bookmarks/BulkBar";
import { BookmarkList } from "../features/bookmarks/BookmarkList";
import { EditDialog } from "../features/bookmarks/EditDialog";
import { FolderTree } from "../features/folders/FolderTree";
import { SearchBar } from "../features/search/SearchBar";
import { Dashboard } from "../features/dashboard/Dashboard";
import { Settings } from "../features/settings/Settings";
import { api } from "../services/client";
import { useLibraryData } from "./useLibraryData";

const pages = [
	["library", "คลังทั้งหมด", Library],
	["inbox", "Inbox", Inbox],
	["fav", "โปรด", Star],
	["unread", "ยังไม่อ่าน", Bookmark],
	["trash", "ถังขยะ", Trash2],
	["stats", "ภาพรวม", ChartColumn],
	["settings", "ตั้งค่า", Settings2],
] as const;
export function LibraryShell() {
	const [view, setView] = useState("library"),
		[query, setQuery] = useState(""),
		[selected, setSelected] = useState<number[]>([]),
		[grid, setGrid] = useState(true),
		[menu, setMenu] = useState(false);
	const [editing, setEditing] = useState<Row>(),
		[error, setError] = useState(""),
		[revision, refresh] = useState(0);
	const search = useRef<HTMLInputElement>(null);
	const saving = useRef(false);
	const reload = () => refresh((n) => n + 1);
	function go(key: string) {
		setView(key);
		setQuery("");
		setMenu(false);
		resetPage();
	}
	useEffect(() => {
		const keys = (e: KeyboardEvent) => {
			if (e.key === "Escape") setMenu(false);
			if (
				e.key === "/" &&
				!["INPUT", "TEXTAREA", "SELECT"].includes(
					(e.target as HTMLElement).tagName,
				)
			) {
				e.preventDefault();
				search.current?.focus();
			}
		};
		document.addEventListener("keydown", keys);
		return () => document.removeEventListener("keydown", keys);
	}, []);
	const {
		rows,
		folders,
		folder,
		tags,
		stats,
		loading,
		page,
		hasMore,
		changePage,
		resetPage,
	} = useLibraryData({
		view,
		query,
		revision,
		setSelected,
		setError,
	});
	const label =
		pages.find((p) => p[0] === view)?.[1] ?? folder?.name ?? view.slice(4);
	async function run(fn: () => Promise<void>) {
		if (saving.current) return;
		saving.current = true;
		setError("");
		try {
			await fn();
			setEditing(undefined);
			setSelected([]);
			reload();
		} catch (err) {
			setError((err as Error).message);
		} finally {
			saving.current = false;
		}
	}
	function patch(items: Row[], data: Patch, bulk = false) {
		if (data.deleted_at && !confirm("ย้าย " + items.length + " รายการลงถังขยะ?"))
			return;
		return run(async () => {
			if (bulk) {
				await api("bookmarks/bulk", "POST", {
					items: items.map(({ id, version }) => ({ id, version })),
					patch: data,
				});
			} else {
				const item = items[0];
				await api("bookmarks/" + item.id, "PATCH", {
					version: item.version,
					patch: data,
				});
			}
		});
	}
	const chosen = rows.filter((r) => selected.includes(r.id));
	const options = folders.map((f) => (
		<option value={f.id} key={f.id}>
			{path(f)}
		</option>
	));
	// Bookmarks can arrive before the menu. Retain the same option key when it loads.
	const editOptions =
		editing && !folders.some((f) => f.id === editing.folder_id)
			? [
					<option key={editing.folder_id} value={editing.folder_id}>
						{editing.folder}
					</option>,
					...options,
				]
			: options;
	function path(f: FolderRow): string {
		const parent = folders.find((p) => p.id === f.parent_id);
		return parent ? path(parent) + " / " + f.name : f.name;
	}
	return (
		<div className="layout">
			{menu && (
				<button
					type="button"
					aria-label="ปิดเมนู"
					className="veil"
					onClick={() => setMenu(false)}
				/>
			)}
			<aside className={menu ? "shown" : ""}>
				<div className="brand">
					<span>
						<BookmarkCheck />
					</span>
					MindCache
				</div>
				<nav>
					{pages.map(([key, name, Icon]) => (
						<button
							type="button"
							className={view === key ? "active" : ""}
							key={key}
							onClick={() => go(key)}
						>
							<Icon />
							{name}
							<small>
								{key === "library"
									? stats?.total
									: key === "fav"
										? stats?.favorites
										: key === "unread"
											? stats?.unread
											: ""}
							</small>
						</button>
					))}
				</nav>
				<div className="sidehead">
					หมวดหมู่
					<button
						type="button"
						title="เพิ่มหมวด"
						onClick={() => {
							const name = prompt("ชื่อหมวดใหม่");
							if (name)
								run(async () => {
									await api("folders", "POST", { name, parent_id: folder?.id });
								});
						}}
					>
						<Plus />
					</button>
				</div>
				<FolderTree
					folders={folders}
					activeFolderId={folder?.id}
					go={go}
					onMove={(id, folderId) => {
						const item = rows.find((row) => row.id === id);
						if (item) patch([item], { folder_id: folderId });
					}}
				/>
				{!!tags.length && (
					<>
						<div className="sidehead">แท็ก</div>
						<div className="flex flex-wrap gap-1">
							{tags.map((t) => (
								<button
									className="tag"
									type="button"
									key={t}
									onClick={() => go("tag:" + t)}
								>
									#{t}
								</button>
							))}
						</div>
					</>
				)}
			</aside>
			<main>
				<SearchBar
					search={search}
					query={query}
					onQuery={(value) => {
						if (["stats", "settings"].includes(view)) setView("library");
						setQuery(value);
						resetPage();
					}}
					onMenu={() => setMenu(true)}
					onRefresh={() => {
						setError("");
						reload();
					}}
				/>
				<div className="mobile shortcuts">
					{pages.slice(0, 4).map(([key, name]) => (
						<button
							type="button"
							key={key}
							className={view === key ? "active" : ""}
							onClick={() => go(key)}
						>
							{name}
						</button>
					))}
					<button type="button" title="ตั้งค่า" onClick={() => go("settings")}>
						<Settings2 />
					</button>
				</div>
				<div className="title">
					<h1>{label}</h1>
					{!["stats", "settings"].includes(view) && (
						<div className="switch">
							<button
								type="button"
								aria-label="ตาราง"
								className={grid ? "active" : ""}
								onClick={() => setGrid(true)}
							>
								<LayoutGrid />
							</button>
							<button
								type="button"
								aria-label="รายการ"
								className={!grid ? "active" : ""}
								onClick={() => setGrid(false)}
							>
								<List />
							</button>
						</div>
					)}
				</div>
				{error && <p role="alert">{error}</p>}
				{view === "settings" ? (
					<Settings changed={reload} />
				) : view === "stats" ? (
					stats && <Dashboard data={stats} />
				) : (
					<>
						{folder && (
							<label>
								ย้ายหมวดไป{" "}
								<select
									value={folder.parent_id ?? 0}
									onChange={(e) => {
										const parent_id = Number(e.target.value) || null;
										run(async () => {
											await api("folders/" + folder.id, "PATCH", {
												version: folder.version,
												parent_id,
											});
										});
									}}
								>
									<option value="0">ระดับบนสุด</option>
									{options}
								</select>
							</label>
						)}
						{chosen.length > 0 && (
							<BulkBar
								chosen={chosen}
								options={options}
								patch={(items, data) => patch(items, data, true)}
								view={view}
							/>
						)}
						<BookmarkList
							loading={loading}
							rows={rows}
							query={query}
							grid={grid}
							selected={selected}
							onSelect={(id, checked) =>
								setSelected(
									checked
										? [...selected, id]
										: selected.filter((current) => current !== id),
								)
							}
							onEdit={setEditing}
							patch={patch}
							page={page}
							hasMore={hasMore}
							changePage={changePage}
						/>
					</>
				)}
			</main>
			<EditDialog
				editing={editing}
				error={error}
				options={editOptions}
				onClose={() => setEditing(undefined)}
				patch={patch}
			/>
		</div>
	);
}
