import type { Related } from "../../../shared/bookmarks";
import { positive } from "../../../shared/validation";
import { all, type Env, owner } from "../../database/db";

// Limit eligible IDs before scoring. Index walks can skip additional trashed rows.
// CROSS JOIN keeps candidate IDs outside the primary-key lookup (no library scan).
// json_each expands at most 12 recent IDs per source tag in one D1 snapshot.
export function related(e: Env, id: number) {
	return all<Related>(
		e,
		`WITH current AS (
			SELECT b.id,b.owner_id,b.folder_id,f.name folder FROM bookmarks b
			JOIN folders f ON f.id=b.folder_id AND f.owner_id=b.owner_id
			WHERE b.owner_id=? AND b.id=? AND b.deleted_at IS NULL
		), labels AS (
			SELECT t.id,t.name,c.id self,c.owner_id FROM current c
			JOIN bookmark_tags bt ON bt.bookmark_id=c.id
			JOIN tags t ON t.id=bt.tag_id AND t.owner_id=c.owner_id
			ORDER BY t.id LIMIT 20
		), siblings AS (
			SELECT b.id FROM bookmarks b INDEXED BY folder_items
			WHERE b.owner_id=? AND b.folder_id=(SELECT folder_id FROM current)
			AND b.id<>? AND b.deleted_at IS NULL ORDER BY b.id DESC LIMIT 12
		), candidates AS (
			SELECT id FROM siblings
			UNION
			SELECT j.value FROM labels l, json_each((
				SELECT json_group_array(bookmark_id) FROM (
					SELECT bt.bookmark_id FROM bookmark_tags bt INDEXED BY by_tag
					CROSS JOIN bookmarks b ON b.id=bt.bookmark_id
					WHERE bt.tag_id=l.id AND bt.bookmark_id<>l.self
					AND b.owner_id=l.owner_id AND b.deleted_at IS NULL
					ORDER BY bookmark_id DESC LIMIT 12
				)
			)) j
		)
		SELECT b.id,b.title,b.original_url,
			CASE WHEN b.original_url='' THEN b.original_content END original_content,
			CASE WHEN count(l.id)>0 THEN 'แท็กเดียวกัน #'||min(l.name)
				ELSE 'หมวดเดียวกัน '||c.folder END reason
		FROM current c CROSS JOIN candidates x
		CROSS JOIN bookmarks b ON b.id=x.id AND b.owner_id=c.owner_id AND b.deleted_at IS NULL
		LEFT JOIN bookmark_tags bt ON bt.bookmark_id=b.id
		LEFT JOIN labels l ON l.id=bt.tag_id
		GROUP BY b.id
		ORDER BY count(l.id) DESC,(b.folder_id=c.folder_id) DESC,b.id DESC LIMIT 3`,
		owner(e),
		positive(id),
		owner(e),
		id,
	);
}
