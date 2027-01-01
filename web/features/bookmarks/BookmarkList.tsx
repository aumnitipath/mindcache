import { ChevronLeft, ChevronRight, Inbox, Plus } from "lucide-react";
import type { Patch, Row } from "../../../shared/bookmarks";
import { BookmarkCard } from "./BookmarkCard";

export function BookmarkList({
	loading,
	error,
	rows,
	hasFilters,
	grid,
	busy,
	selected,
	onSelect,
	onEdit,
	patch,
	page,
	hasMore,
	changePage,
	retry,
	clearFilters,
	onAdd,
}: {
	loading: boolean;
	error: boolean;
	rows: Row[];
	hasFilters: boolean;
	grid: boolean;
	busy: boolean;
	selected: number[];
	onSelect: (id: number, checked: boolean) => void;
	onEdit: (row: Row) => void;
	patch: (items: Row[], data: Patch) => void;
	page: number;
	hasMore: boolean;
	changePage: (direction: "next" | "previous") => void;
	retry: () => void;
	clearFilters: () => void;
	onAdd: () => void;
}) {
	return (
		<>
			{error ? (
				<div className="empty">
					<p role="alert">โหลดรายการไม่ได้ ตรวจการเชื่อมต่อแล้วลองใหม่</p>
					<button type="button" className="primary" onClick={retry}>
						ลองใหม่
					</button>
				</div>
			) : rows.length ? (
				<section
					aria-label="บุ๊กมาร์ก"
					aria-busy={loading}
					className={grid ? "cards" : "rows"}
				>
					{rows.map((row) => (
						<BookmarkCard
							key={row.id}
							row={row}
							checked={selected.includes(row.id)}
							busy={busy || loading}
							onSelect={(checked) => onSelect(row.id, checked)}
							onEdit={onEdit}
							patch={(data) => patch([row], data)}
						/>
					))}
				</section>
			) : loading ? (
				<div className="empty">
					<p role="status">กำลังโหลด…</p>
				</div>
			) : (
				<div className="empty">
					<Inbox aria-hidden="true" />
					<h2>{hasFilters ? "ไม่พบผลการค้นหา" : "ยังไม่มีรายการ"}</h2>
					<button
						type="button"
						className="primary"
						onClick={hasFilters ? clearFilters : onAdd}
					>
						{hasFilters ? (
							"ล้างตัวกรอง"
						) : (
							<>
								<Plus aria-hidden="true" />
								เพิ่มลิงก์
							</>
						)}
					</button>
				</div>
			)}
			{(rows.length > 0 || page > 1) && (
				<div className="pager">
					<button
						type="button"
						disabled={page === 1 || loading || error}
						onClick={() => changePage("previous")}
					>
						<ChevronLeft aria-hidden="true" />
						ก่อนหน้า
					</button>
					<small>หน้า {page}</small>
					<button
						type="button"
						disabled={!hasMore || loading || error}
						onClick={() => changePage("next")}
					>
						ถัดไป
						<ChevronRight aria-hidden="true" />
					</button>
				</div>
			)}
		</>
	);
}
