-- Link checks, versions and locks are not part of a backup. Only count changes
-- to exported columns, so those writes cannot invalidate a running export.
DROP TRIGGER IF EXISTS revision_bookmarks_update;
CREATE TRIGGER revision_bookmarks_update AFTER UPDATE ON bookmarks
WHEN NEW.id IS NOT OLD.id OR NEW.owner_id IS NOT OLD.owner_id
 OR NEW.original_url IS NOT OLD.original_url
 OR NEW.capture_source IS NOT OLD.capture_source
 OR NEW.original_content IS NOT OLD.original_content
 OR NEW.title IS NOT OLD.title OR NEW.note IS NOT OLD.note
 OR NEW.folder_id IS NOT OLD.folder_id
 OR NEW.favorite IS NOT OLD.favorite OR NEW.is_read IS NOT OLD.is_read
 OR NEW.created_at IS NOT OLD.created_at OR NEW.deleted_at IS NOT OLD.deleted_at
 OR NEW.summary IS NOT OLD.summary
BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT OLD.owner_id UNION SELECT NEW.owner_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
