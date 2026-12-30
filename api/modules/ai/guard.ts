// The callback must still refer to this exact result under current consent
// when the bookmark write executes, not just when the button was read.
export const suggestionGuard = `EXISTS(
	SELECT 1 FROM suggestions s
	JOIN settings a ON a.owner_id=bookmarks.owner_id
	JOIN bot_contexts c ON c.owner_id=a.owner_id AND c.purpose='suggestion'
		AND c.ref=? AND c.expires>?
	WHERE s.bookmark_id=bookmarks.id AND s.version=bookmarks.version
		AND a.provider=? AND a.enabled=1
		AND json_extract(c.payload,'$.id')=s.bookmark_id
		AND json_extract(c.payload,'$.version')=s.version
		AND json_extract(c.payload,'$.provider')=a.provider
		AND json_extract(c.payload,'$.epoch')=a.epoch
		AND (json_extract(c.payload,'$.auto')=0 OR a.auto=1)
		AND json_extract(c.payload,'$.result')=s.result
)`;
