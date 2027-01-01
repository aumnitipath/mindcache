import {
	Bookmark,
	BookmarkCheck,
	ChartColumn,
	Folder,
	Inbox,
	Library,
	Plus,
	Settings2,
	Star,
	Trash2,
} from "lucide-react";
import type { Folder as FolderRow } from "../../shared/bookmarks";
import { FolderTree } from "../features/folders/FolderTree";

export const pages = [
	["library", "คลังทั้งหมด", Library],
	["inbox", "Inbox", Inbox],
	["fav", "โปรด", Star],
	["unread", "ยังไม่อ่าน", Bookmark],
	["stats", "ภาพรวม", ChartColumn],
	["trash", "ถังขยะ", Trash2],
	["settings", "ตั้งค่า", Settings2],
] as const;

export function Brand() {
	return (
		<div className="brand">
			<span>
				<BookmarkCheck aria-hidden="true" />
			</span>
			MindCache
		</div>
	);
}

export function LibraryNavigation({
	view,
	folders,
	folderId,
	tags,
	go,
	addFolder,
	move,
}: {
	view: string;
	folders: FolderRow[];
	folderId?: number;
	tags: string[];
	go: (view: string) => void;
	addFolder: () => void;
	move: (id: number, folder: number) => void;
}) {
	return (
		<>
			<nav aria-label="มุมมองคลัง" className="nav-list">
				{pages.map(([key, label, Icon]) => (
					<button
						type="button"
						key={key}
						aria-current={key === view ? "page" : undefined}
						onClick={() => go(key)}
					>
						<Icon aria-hidden="true" />
						{label}
					</button>
				))}
			</nav>
			<div className="sidehead">
				<h2>หมวดหมู่</h2>
				<button
					type="button"
					className="icon"
					aria-label="เพิ่มหมวด"
					onClick={addFolder}
				>
					<Plus aria-hidden="true" />
				</button>
			</div>
			<div className="nav-list">
				<FolderTree
					folders={folders}
					activeFolderId={folderId}
					go={go}
					onMove={move}
				/>
			</div>
			{tags.length > 0 && (
				<>
					<div className="sidehead">
						<h2>แท็ก</h2>
					</div>
					<div className="tag-list">
						{tags.map((tag) => (
							<button
								type="button"
								className="tag"
								key={tag}
								aria-current={view === "tag:" + tag ? "page" : undefined}
								onClick={() => go("tag:" + tag)}
							>
								#{tag}
							</button>
						))}
					</div>
				</>
			)}
		</>
	);
}

export function BottomNav({
	view,
	go,
	onFolders,
	onAdd,
}: {
	view: string;
	go: (view: string) => void;
	onFolders: () => void;
	onAdd: () => void;
}) {
	return (
		<nav className="bottom-nav" aria-label="เมนูหลัก">
			<button
				type="button"
				aria-current={view === "library" ? "page" : undefined}
				onClick={() => go("library")}
			>
				<Library aria-hidden="true" />
				คลัง
			</button>
			<button type="button" aria-haspopup="dialog" onClick={onFolders}>
				<Folder aria-hidden="true" />
				หมวด
			</button>
			<button
				type="button"
				className="nav-add"
				aria-label="เพิ่มลิงก์"
				aria-haspopup="dialog"
				onClick={onAdd}
			>
				<Plus aria-hidden="true" />
				เพิ่ม
			</button>
			<button
				type="button"
				aria-current={view === "settings" ? "page" : undefined}
				onClick={() => go("settings")}
			>
				<Settings2 aria-hidden="true" />
				ตั้งค่า
			</button>
		</nav>
	);
}
