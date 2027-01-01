ALTER TABLE bookmarks ADD COLUMN title_locked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookmarks ADD COLUMN folder_locked INTEGER NOT NULL DEFAULT 0;
UPDATE bookmarks SET title_locked=1,folder_locked=1 WHERE source IN ('manual','ai');

-- Preserve manual imports, including inserts from an older Worker during rollback.
CREATE TRIGGER lock_import AFTER INSERT ON bookmarks WHEN NEW.source IN ('manual','ai')
BEGIN
 UPDATE bookmarks SET title_locked=1,folder_locked=1 WHERE id=NEW.id;
END;

CREATE TABLE bot_contexts(
 owner_id TEXT NOT NULL, purpose TEXT NOT NULL, ref TEXT NOT NULL,
 payload TEXT NOT NULL, expires INTEGER NOT NULL,
 PRIMARY KEY(owner_id,purpose,ref)
);
CREATE INDEX context_expiry ON bot_contexts(expires);

-- A V1 PATCH sets source but has no per-field lock columns. Only lock
-- fields it actually changed during the overlap between Worker versions.
CREATE TRIGGER lock_legacy_edit AFTER UPDATE OF source ON bookmarks
WHEN NEW.source IN ('manual','ai') AND (
 (NEW.title_locked=0 AND NEW.title IS NOT OLD.title) OR
 (NEW.folder_locked=0 AND NEW.folder_id IS NOT OLD.folder_id)
)
BEGIN
 UPDATE bookmarks SET
  title_locked=NEW.title_locked OR NEW.title IS NOT OLD.title,
  folder_locked=NEW.folder_locked OR NEW.folder_id IS NOT OLD.folder_id
 WHERE id=NEW.id;
END;
