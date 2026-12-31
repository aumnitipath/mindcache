import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { Related } from "../../../shared/bookmarks";
import { url } from "../../../shared/url";
import { api } from "../../services/client";
import { tg } from "../../services/telegram";

function usable(item: Related) {
	if (!item.original_url) return !!item.original_content;
	try {
		url(item.original_url);
		return true;
	} catch {
		return false;
	}
}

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
			{items.map((item) =>
				item.original_url ? (
					<a
						key={item.id}
						href={item.original_url}
						target="_blank"
						rel="noreferrer"
						onClick={(event) => {
							void api(`bookmarks/${item.id}/open`, "POST").catch(() => {});
							if (tg?.openLink) {
								event.preventDefault();
								tg.openLink(item.original_url);
							}
						}}
					>
						{item.title} · #{item.id}{" "}
						<ExternalLink className="inline" aria-hidden="true" />
						<small>{item.reason}</small>
					</a>
				) : (
					<details key={item.id}>
						<summary>
							{item.title} · #{item.id}
							<small>{item.reason}</small>
						</summary>
						<p>{item.original_content}</p>
					</details>
				),
			)}
		</section>
	);
}
