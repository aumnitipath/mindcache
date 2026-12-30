import { Check, ExternalLink, Star } from "lucide-react";
import type { Patch, Row } from "../../../shared/bookmarks";
import { api } from "../../services/client";
import { tg } from "../../services/telegram";

const date = (time: number) =>
	new Date(time).toLocaleDateString("th-TH", {
		timeZone: "Asia/Bangkok",
		day: "numeric",
		month: "short",
		year: "2-digit",
	});

export function BookmarkCard({
	row: r,
	checked,
	onSelect,
	onEdit,
	patch,
}: {
	row: Row;
	checked: boolean;
	onSelect: (checked: boolean) => void;
	onEdit: (row: Row) => void;
	patch: (data: Patch) => void;
}) {
	const host = r.original_url ? new URL(r.original_url).hostname : "ข้อความ";
	return (
		<article
			draggable
			onDragStart={(e) => e.dataTransfer.setData("text/plain", String(r.id))}
		>
			<div className="domain">
				<input
					type="checkbox"
					aria-label={"เลือก " + r.title}
					checked={checked}
					onChange={(e) => onSelect(e.target.checked)}
				/>
				<span>{host}</span>
				<button
					type="button"
					aria-label="สลับรายการโปรด"
					onClick={() => patch({ favorite: 1 - r.favorite })}
				>
					<Star className={r.favorite ? "gold" : ""} />
				</button>
			</div>
			<button type="button" className="detail" onClick={() => onEdit(r)}>
				<strong>{r.title}</strong>
				<span>
					{r.note || r.summary || r.original_content || r.original_url}
				</span>
			</button>
			<div className="chips">
				<span>{r.folder}</span>
				{r.tags.slice(0, 2).map((t) => (
					<span key={t}>#{t}</span>
				))}
			</div>
			<footer>
				<button type="button" onClick={() => patch({ is_read: 1 - r.is_read })}>
					{r.is_read ? <Check /> : <span className="dot" />}
					{r.is_read ? "อ่านแล้ว" : "ยังไม่อ่าน"}
				</button>
				<small>{date(r.created_at)}</small>
				{r.deleted_at ? (
					<button type="button" onClick={() => patch({ deleted_at: null })}>
						กู้คืน
					</button>
				) : r.original_url ? (
					<a
						aria-label={"เปิด " + r.title}
						href={r.original_url}
						target="_blank"
						rel="noreferrer"
						onClick={(e) => {
							void api("bookmarks/" + r.id + "/open", "POST").catch(() => {});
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
}
