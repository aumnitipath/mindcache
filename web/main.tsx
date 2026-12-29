import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
	Bookmark,
	BookmarkCheck,
	ChartColumn,
	Check,
	ChevronLeft,
	ChevronRight,
	ExternalLink,
	Folder,
	Inbox,
	LayoutGrid,
	List,
	Plus,
	Search,
	Settings2,
	Star,
	Trash2,
	X,
	Menu,
	Library,
	RefreshCw,
} from "lucide-react";
import { api, start, tg } from "./client";
import { Settings } from "./settings";
import type { Row, Patch, Folder as FolderRow } from "../shared/bookmarks";
import "./style.css";
const pages = [
	["library", "คลังทั้งหมด", Library],
	["inbox", "Inbox", Inbox],
	["fav", "โปรด", Star],
	["unread", "ยังไม่อ่าน", Bookmark],
	["trash", "ถังขยะ", Trash2],
	["stats", "ภาพรวม", ChartColumn],
	["settings", "ตั้งค่า", Settings2],
] as const;
type Stats = {
	total: number;
	unread: number;
	favorites: number;
	opens: number;
	trend: { day: string; n: number }[];
	top: { name: string; n: number }[];
};
const date = (time: number) =>
	new Date(time).toLocaleDateString("th-TH", {
		timeZone: "Asia/Bangkok",
		day: "numeric",
		month: "short",
		year: "2-digit",
	});
function Dashboard({ data }: { data: Stats }) {
	const days = Array.from({ length: 30 }, (_, i) => {
		const day = new Date(Date.now() + 25200000 - (29 - i) * 86400000)
			.toISOString()
			.slice(0, 10);
		return { day, n: data.trend.find((t) => t.day === day)?.n ?? 0 };
	});
	const max = Math.max(1, ...days.map((d) => d.n));
	return (
		<section className="settings">
			<div className="panel">
				<h2>
					บันทึกทั้งหมด {data.total} · ยังไม่อ่าน {data.unread}
				</h2>
				<p>เปิดจากปุ่มในแอป {data.opens} ครั้ง ใน 30 วัน</p>
				<h2>บันทึกย้อนหลัง 30 วัน</h2>
				<div className="chart">
					{days.map((d) => (
						<span
							key={d.day}
							title={d.day + " · " + d.n}
							style={{ height: Math.max(2, (100 * d.n) / max) + "%" }}
						/>
					))}
				</div>
				<div className="flex justify-between">
					<small>{days[0].day}</small>
					<small>วันนี้</small>
				</div>
			</div>
			<div className="panel">
				<h2>หมวดที่ใช้บ่อย</h2>
				{data.top.map((t) => (
					<p key={t.name}>
						{t.name} · {t.n}
					</p>
				))}
			</div>
		</section>
	);
}
function LibraryApp() {
	const [view, setView] = useState("library"),
		[query, setQuery] = useState(""),
		[page, setPage] = useState(1),
		[rows, setRows] = useState<Row[]>([]),
		[selected, setSelected] = useState<number[]>([]),
		[grid, setGrid] = useState(true),
		[menu, setMenu] = useState(false);
	const [folders, setFolders] = useState<FolderRow[]>([]),
		[tags, setTags] = useState<string[]>([]),
		[stats, setStats] = useState<Stats>(),
		[editing, setEditing] = useState<Row>(),
		[error, setError] = useState(""),
		[loading, setLoading] = useState(true),
		[revision, refresh] = useState(0);
	const search = useRef<HTMLInputElement>(null),
		dialog = useRef<HTMLDialogElement>(null);
	const folder = folders.find(
		(f) =>
			view === "folder:" + f.id ||
			(view === "inbox" && f.name === "Inbox" && !f.parent_id),
	);
	const label =
		pages.find((p) => p[0] === view)?.[1] ?? folder?.name ?? view.slice(4);
	const reload = () => refresh((n) => n + 1);
	function go(key: string) {
		setView(key);
		setQuery("");
		setMenu(false);
		setPage(1);
		setSelected([]);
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
	}, [revision]);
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
	}, [view, folder, page, query, revision]);
	useEffect(() => {
		if (editing) dialog.current?.showModal();
		else dialog.current?.close();
	}, [editing]);
	async function run(fn: () => Promise<void>) {
		setError("");
		try {
			await fn();
			setEditing(undefined);
		} catch (err) {
			setError((err as Error).message);
		} finally {
			reload();
		}
	}
	function patch(items: Row[], data: Patch) {
		if (data.deleted_at && !confirm("ย้าย " + items.length + " รายการลงถังขยะ?"))
			return;
		return run(async () => {
			for (const item of items)
				await api("bookmarks/" + item.id, "PATCH", {
					version: item.version,
					patch: data,
				});
		});
	}
	const chosen = rows.filter((r) => selected.includes(r.id));
	const options = folders.map((f) => (
		<option value={f.id} key={f.id}>
			{path(f)}
		</option>
	));
	function path(f: FolderRow): string {
		const parent = folders.find((p) => p.id === f.parent_id);
		return parent ? path(parent) + " / " + f.name : f.name;
	}
	function tree(parent: number | null = null, depth = 0): React.ReactNode {
		return folders
			.filter((f) => f.parent_id === parent)
			.map((f) => (
				<div key={f.id}>
					<button
						type="button"
						className={folder?.id === f.id ? "active" : ""}
						style={{ paddingLeft: 12 + depth * 12 }}
						onClick={() => go("folder:" + f.id)}
						onDragOver={(e) => e.preventDefault()}
						onDrop={(e) => {
							const item = rows.find(
								(r) => r.id === Number(e.dataTransfer.getData("text/plain")),
							);
							if (item) patch([item], { folder_id: f.id });
						}}
					>
						<Folder />
						{f.name}
					</button>
					{tree(f.id, depth + 1)}
				</div>
			));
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
				{tree()}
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
				<header>
					<button
						type="button"
						aria-label="เมนู"
						className="mobile"
						onClick={() => setMenu(true)}
					>
						<Menu />
					</button>
					<label className="search">
						<span className="sr-only">ค้นหา</span>
						<Search />
						<input
							ref={search}
							type="search"
							placeholder="ค้นหาชื่อ ลิงก์ โน้ต หรือแท็ก"
							maxLength={200}
							value={query}
							onChange={(e) => {
								if (["stats", "settings"].includes(view)) setView("library");
								setQuery(e.target.value);
								setPage(1);
							}}
						/>
					</label>
					<button
						type="button"
						title="โหลดใหม่"
						onClick={() => {
							setError("");
							reload();
						}}
					>
						<RefreshCw />
					</button>
				</header>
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
							<div className="bulk">
								<span>เลือก {chosen.length}</span>
								<select
									aria-label="ย้ายไป"
									value=""
									onChange={(e) =>
										patch(chosen, { folder_id: Number(e.target.value) })
									}
								>
									<option value="" disabled>
										ย้ายไป
									</option>
									{options}
								</select>
								<button
									type="button"
									onClick={() => patch(chosen, { is_read: 1 })}
								>
									อ่านแล้ว
								</button>
								<button
									type="button"
									onClick={() =>
										patch(chosen, {
											deleted_at: view === "trash" ? null : Date.now(),
										})
									}
								>
									{view === "trash" ? "กู้คืน" : "ลบ"}
								</button>
							</div>
						)}
						{loading ? (
							<p role="status">กำลังโหลด…</p>
						) : !rows.length ? (
							<div className="empty">
								<Inbox />
								<p>{query ? "ไม่พบผลการค้นหา" : "ยังไม่มีรายการ"}</p>
							</div>
						) : (
							<section className={grid ? "cards" : "rows"}>
								{rows.map((r) => {
									const host = r.original_url
										? new URL(r.original_url).hostname
										: "ข้อความ";
									return (
										<article
											draggable
											key={r.id}
											onDragStart={(e) =>
												e.dataTransfer.setData("text/plain", String(r.id))
											}
										>
											<div className="domain">
												<input
													type="checkbox"
													aria-label={"เลือก " + r.title}
													checked={selected.includes(r.id)}
													onChange={(e) =>
														setSelected(
															e.target.checked
																? [...selected, r.id]
																: selected.filter((id) => id !== r.id),
														)
													}
												/>
												<span>{host}</span>
												<button
													type="button"
													aria-label="สลับรายการโปรด"
													onClick={() =>
														patch([r], { favorite: 1 - r.favorite })
													}
												>
													<Star className={r.favorite ? "gold" : ""} />
												</button>
											</div>
											<button
												type="button"
												className="detail"
												onClick={() => setEditing(r)}
											>
												<strong>{r.title}</strong>
												<span>
													{r.note ||
														r.summary ||
														r.original_content ||
														r.original_url}
												</span>
											</button>
											<div className="chips">
												<span>{r.folder}</span>
												{r.tags.slice(0, 2).map((t) => (
													<span key={t}>#{t}</span>
												))}
											</div>
											<footer>
												<button
													type="button"
													onClick={() => patch([r], { is_read: 1 - r.is_read })}
												>
													{r.is_read ? <Check /> : <span className="dot" />}
													{r.is_read ? "อ่านแล้ว" : "ยังไม่อ่าน"}
												</button>
												<small>{date(r.created_at)}</small>
												{r.deleted_at ? (
													<button
														type="button"
														onClick={() => patch([r], { deleted_at: null })}
													>
														กู้คืน
													</button>
												) : r.original_url ? (
													<a
														aria-label={"เปิด " + r.title}
														href={r.original_url}
														target="_blank"
														rel="noreferrer"
														onClick={(e) => {
															void api(
																"bookmarks/" + r.id + "/open",
																"POST",
															).catch(() => {});
															if (tg?.openLink) {
																e.preventDefault();
																tg.openLink(r.original_url);
															}
														}}
													>
														<ExternalLink />
													</a>
												) : null}
											</footer>
										</article>
									);
								})}
							</section>
						)}
						<div className="pager">
							<button
								type="button"
								disabled={page === 1}
								onClick={() => setPage(page - 1)}
							>
								<ChevronLeft />
								ก่อนหน้า
							</button>
							<small>หน้า {page}</small>
							<button
								type="button"
								disabled={rows.length < 10}
								onClick={() => setPage(page + 1)}
							>
								ถัดไป
								<ChevronRight />
							</button>
						</div>
					</>
				)}
			</main>
			<dialog ref={dialog} onClose={() => setEditing(undefined)}>
				{editing && (
					<form
						key={editing.id}
						onSubmit={(e) => {
							e.preventDefault();
							const data = new FormData(e.currentTarget);
							patch([editing], {
								title: String(data.get("title")),
								note: String(data.get("note")),
								folder_id: Number(data.get("folder")),
								tags: String(data.get("tags")).split(/\s+/).filter(Boolean),
							});
						}}
					>
						<div className="title">
							<h2>แก้ไขบุ๊กมาร์ก</h2>
							<button
								type="button"
								aria-label="ปิด"
								onClick={() => setEditing(undefined)}
							>
								<X />
							</button>
						</div>
						{editing.original_url && <p>{editing.original_url}</p>}
						{editing.original_content &&
							editing.original_content !== editing.original_url && (
								<details>
									<summary>ข้อความต้นฉบับจาก iPhone</summary>
									<p
										style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
									>
										{editing.original_content}
									</p>
								</details>
							)}
						<label>
							ชื่อ
							<input
								required
								name="title"
								maxLength={250}
								defaultValue={editing.title}
							/>
						</label>
						<label>
							หมวด
							<select name="folder" defaultValue={editing.folder_id}>
								{options}
							</select>
						</label>
						<label>
							แท็ก
							<input name="tags" defaultValue={editing.tags.join(" ")} />
						</label>
						<label>
							โน้ต
							<textarea
								name="note"
								maxLength={1500}
								rows={4}
								defaultValue={editing.note}
							/>
						</label>
						{editing.link_status && <p>ตรวจลิงก์ · {editing.link_status}</p>}
						{editing.summary && <p>จากข้อมูลหน้าเว็บ · {editing.summary}</p>}
						{error && <p role="alert">{error}</p>}
						<div className="flex justify-between">
							<button
								type="button"
								onClick={() =>
									patch([editing], {
										deleted_at: editing.deleted_at ? null : Date.now(),
									})
								}
							>
								<Trash2 />
								{editing.deleted_at ? "กู้คืน" : "ลบ"}
							</button>
							<button type="submit" className="primary">
								บันทึก
							</button>
						</div>
					</form>
				)}
			</dialog>
		</div>
	);
}
function App() {
	const [logged, setLogged] = useState<boolean>();
	useEffect(() => {
		const logout = () => setLogged(false);
		window.addEventListener("logout", logout);
		start().then(setLogged).catch(logout);
		return () => window.removeEventListener("logout", logout);
	}, []);
	return logged ? (
		<LibraryApp />
	) : (
		<div className="gate">
			<div className="brand">
				<span>
					<BookmarkCheck />
				</span>
				MindCache
			</div>
			<h1>
				{logged === false ? "เปิด MindCache จาก Telegram" : "กำลังตรวจสอบ…"}
			</h1>
			{logged === false && <p>เปิดแชตกับบอต แล้วกดปุ่มเมนูหรือพิมพ์ /app</p>}
		</div>
	);
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
