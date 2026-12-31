import { ExternalLink } from "lucide-react";
import type { Related, Rediscovery } from "../../../shared/bookmarks";
import { url } from "../../../shared/url";
import { api } from "../../services/client";
import { tg } from "../../services/telegram";

export function usable(item: Related | Rediscovery) {
	if (!item.original_url) return !!item.original_content;
	try {
		url(item.original_url);
		return true;
	} catch {
		return false;
	}
}

export function BookmarkPreview({
	item,
	caption,
}: {
	item: Related | Rediscovery;
	caption: string;
}) {
	const title = (
		<span className="preview-title">
			<span className="preview-name">{item.title}</span>{" "}
			<span className="preview-id">· #{item.id}</span>
			{item.original_url && (
				<>
					{" "}
					<ExternalLink className="inline" aria-hidden="true" />
				</>
			)}
		</span>
	);
	return item.original_url ? (
		<a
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
			{title}
			<small>{caption}</small>
		</a>
	) : (
		<details>
			<summary>
				{title}
				<small>{caption}</small>
			</summary>
			<p>{item.original_content}</p>
		</details>
	);
}
