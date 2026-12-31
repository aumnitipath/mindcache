import { useEffect, useState } from "react";
import type { Related } from "../../../shared/bookmarks";
import { api } from "../../services/client";
import { BookmarkPreview, usable } from "./BookmarkPreview";

// The parent sheet is keyed by bookmark id. Keep its draft intact while reading.
export function RelatedBookmarks({ id }: { id: number }) {
	const [items, setItems] = useState<Related[]>([]);
	useEffect(() => {
		let live = true;
		api<Related[]>(`bookmarks/${id}/related`)
			.then((rows) => {
				if (live) setItems(rows.filter(usable));
			})
			.catch(() => {
				// Optional suggestions must never block the editor.
				if (live) setItems([]);
			});
		return () => {
			live = false;
		};
	}, [id]);

	if (!items.length) return null;
	return (
		<section className="related" aria-labelledby="related-heading">
			<h3 id="related-heading">รายการที่เกี่ยวข้อง</h3>
			{items.map((item) => (
				<BookmarkPreview key={item.id} item={item} caption={item.reason} />
			))}
		</section>
	);
}
