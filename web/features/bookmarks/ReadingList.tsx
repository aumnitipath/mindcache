import { useState } from "react";
import { BookOpen } from "lucide-react";
import type { Rediscovery } from "../../../shared/bookmarks";
import { BookmarkPreview, usable } from "./BookmarkPreview";
import { bookmarkDate } from "./bookmarkDate";

export function ReadingList({ items }: { items: Rediscovery[] }) {
	const [hidden, setHidden] = useState(false);
	const rows = items.filter(usable);
	if (!rows.length) return null;

	return (
		<section className="reading-list" aria-labelledby="reading-heading">
			<div className="reading-header">
				<h2 id="reading-heading">
					<BookOpen aria-hidden="true" />
					กลับมาอ่าน
				</h2>
				<button
					type="button"
					aria-expanded={!hidden}
					onClick={() => setHidden(!hidden)}
				>
					{hidden ? "แสดง" : "ซ่อน"}
				</button>
			</div>
			{!hidden && (
				<div className="reading-items">
					{rows.map((item) => (
						<BookmarkPreview
							key={item.id}
							item={item}
							caption={"บันทึกเมื่อ " + bookmarkDate(item.created_at)}
						/>
					))}
				</div>
			)}
		</section>
	);
}
