import { ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import type { Patch, Row } from "../../../shared/bookmarks";
import { BookmarkCard } from "./BookmarkCard";

export function BookmarkList({
	loading,
	rows,
	query,
	grid,
	selected,
	onSelect,
	onEdit,
	patch,
	page,
	setPage,
}: {
	loading: boolean;
	rows: Row[];
	query: string;
	grid: boolean;
	selected: number[];
	onSelect: (id: number, checked: boolean) => void;
	onEdit: (row: Row) => void;
	patch: (items: Row[], data: Patch) => void;
	page: number;
	setPage: (page: number) => void;
}) {
	return (
		<>
			{loading ? (
				<p role="status">กำลังโหลด…</p>
			) : !rows.length ? (
				<div className="empty">
					<Inbox />
					<p>{query ? "ไม่พบผลการค้นหา" : "ยังไม่มีรายการ"}</p>
				</div>
			) : (
				<section className={grid ? "cards" : "rows"}>
					{rows.map((row) => (
						<BookmarkCard
							key={row.id}
							row={row}
							checked={selected.includes(row.id)}
							onSelect={(checked) => onSelect(row.id, checked)}
							onEdit={onEdit}
							patch={(data) => patch([row], data)}
						/>
					))}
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
	);
}
