import { Check, FileText, Pencil, Star } from "lucide-react";
import type { Patch, Row } from "../../../shared/bookmarks";
import { api } from "../../services/client";
import { tg } from "../../services/telegram";
import { bookmarkDate } from "./bookmarkDate";

export function BookmarkCard({
	row,
	checked,
	busy,
	onSelect,
	onEdit,
	patch,
}: {
	row: Row;
	checked: boolean;
	busy: boolean;
	onSelect: (checked: boolean) => void;
	onEdit: (row: Row) => void;
	patch: (data: Patch) => void;
}) {
	const host = row.original_url ? new URL(row.original_url).hostname : "ข้อความ";
	const note =
		row.note ||
		row.summary ||
		row.description ||
		row.original_content ||
		row.original_url;
	const content = (
		<>
			<strong id={"title-" + row.id}>{row.title}</strong>
			{note && note !== row.title && <span>{note}</span>}
		</>
	);
	return (
		<article
			className="bookmark"
			data-selected={checked || undefined}
			draggable={!row.deleted_at && !busy}
			onDragStart={(event) =>
				event.dataTransfer.setData("text/plain", String(row.id))
			}
		>
			<div className="bookmark-top">
				<span className="domain-mark" aria-hidden="true">
					{row.original_url ? (
						host
							.replace(/^www\./i, "")
							.charAt(0)
							.toUpperCase()
					) : (
						<FileText />
					)}
				</span>
				<div className="bookmark-meta">
					<span title={host}>{host}</span>
					<span title={row.folder}>{row.folder}</span>
				</div>
				{!row.deleted_at && (
					<button
						type="button"
						className="icon favorite"
						aria-label="สลับรายการโปรด"
						aria-pressed={!!row.favorite}
						disabled={busy}
						onClick={() => patch({ favorite: 1 - row.favorite })}
					>
						<Star
							aria-hidden="true"
							className={row.favorite ? "gold" : undefined}
						/>
					</button>
				)}
			</div>
			{row.original_url && !row.deleted_at ? (
				<a
					className="detail"
					aria-label={"เปิด " + row.title}
					href={row.original_url}
					target="_blank"
					rel="noreferrer"
					draggable={false}
					onClick={(event) => {
						void api("bookmarks/" + row.id + "/open", "POST").catch(() => {});
						if (tg?.openLink) {
							event.preventDefault();
							tg.openLink(row.original_url);
						}
					}}
				>
					{content}
				</a>
			) : (
				<button
					type="button"
					className="detail"
					aria-labelledby={"title-" + row.id}
					aria-disabled={busy || undefined}
					onClick={() => {
						if (!busy) onEdit(row);
					}}
				>
					{content}
				</button>
			)}
			{row.tags.length > 0 && (
				<div className="chips">
					{row.tags.slice(0, 2).map((tag) => (
						<span title={tag} key={tag}>
							#{tag}
						</span>
					))}
					{row.tags.length > 2 && (
						<span title={`อีก ${row.tags.length - 2} แท็ก`}>
							+{row.tags.length - 2}
						</span>
					)}
				</div>
			)}
			<footer className="bookmark-footer">
				<label className="select-bookmark">
					<input
						type="checkbox"
						aria-label={"เลือก " + row.title}
						checked={checked}
						onChange={(event) => onSelect(event.target.checked)}
					/>
					<span aria-hidden="true">
						<Check />
					</span>
				</label>
				{!row.deleted_at && (
					<button
						type="button"
						className="read-state"
						disabled={busy}
						onClick={() => patch({ is_read: 1 - row.is_read })}
					>
						{row.is_read ? (
							<Check aria-hidden="true" />
						) : (
							<span aria-hidden="true" className="dot" />
						)}
						{row.is_read ? "อ่านแล้ว" : "ยังไม่อ่าน"}
					</button>
				)}
				<small>{bookmarkDate(row.created_at)}</small>
				{row.deleted_at ? (
					<button
						type="button"
						className="card-action"
						disabled={busy}
						onClick={() => patch({ deleted_at: null })}
					>
						กู้คืน
					</button>
				) : (
					<button
						type="button"
						className="card-action"
						aria-label={"แก้ไข " + row.title}
						aria-disabled={busy || undefined}
						onClick={() => {
							if (!busy) onEdit(row);
						}}
					>
						แก้ไข <Pencil aria-hidden="true" />
					</button>
				)}
			</footer>
		</article>
	);
}
