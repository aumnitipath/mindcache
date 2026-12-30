CREATE TABLE library_revision (
 owner_id TEXT PRIMARY KEY,
 rev INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE export_runs (
 owner_id TEXT NOT NULL,
 run_id TEXT NOT NULL,
 rev INTEGER NOT NULL,
 upper_id INTEGER NOT NULL,
 bot_key TEXT,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','complete','failed','unknown')),
 expires INTEGER NOT NULL,
 PRIMARY KEY(owner_id,run_id),
 UNIQUE(owner_id,bot_key)
);
CREATE INDEX export_expiry ON export_runs(owner_id,expires);
-- Export includes trash. The recent index orders by deleted_at before id.
CREATE INDEX export_bookmarks ON bookmarks(owner_id,id DESC);
CREATE TABLE export_parts (
 owner_id TEXT NOT NULL,
 run_id TEXT NOT NULL,
 part_no INTEGER NOT NULL,
 cursor INTEGER,
 next_id INTEGER,
 item_count INTEGER NOT NULL,
 checksum TEXT NOT NULL,
 payload TEXT,
 PRIMARY KEY(owner_id,run_id,part_no),
 FOREIGN KEY(owner_id,run_id) REFERENCES export_runs(owner_id,run_id) ON DELETE CASCADE
);

-- Track every affected owner, even for writes made by a previous Worker.
CREATE TRIGGER revision_bookmarks_insert AFTER INSERT ON bookmarks BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT NEW.owner_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
CREATE TRIGGER revision_bookmarks_update AFTER UPDATE ON bookmarks BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT OLD.owner_id UNION SELECT NEW.owner_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
CREATE TRIGGER revision_bookmarks_delete AFTER DELETE ON bookmarks BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT OLD.owner_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
CREATE TRIGGER revision_folders_insert AFTER INSERT ON folders BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT NEW.owner_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
CREATE TRIGGER revision_folders_update AFTER UPDATE ON folders BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT OLD.owner_id UNION SELECT NEW.owner_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
CREATE TRIGGER revision_folders_delete AFTER DELETE ON folders BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT OLD.owner_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
CREATE TRIGGER revision_tags_insert AFTER INSERT ON tags BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT NEW.owner_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
CREATE TRIGGER revision_tags_update AFTER UPDATE ON tags BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT OLD.owner_id UNION SELECT NEW.owner_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
CREATE TRIGGER revision_tags_delete AFTER DELETE ON tags BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT OLD.owner_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
CREATE TRIGGER revision_bookmark_tags_insert AFTER INSERT ON bookmark_tags BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT owner_id FROM bookmarks WHERE id=NEW.bookmark_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
CREATE TRIGGER revision_bookmark_tags_update AFTER UPDATE ON bookmark_tags BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT owner_id FROM bookmarks WHERE id=OLD.bookmark_id UNION SELECT owner_id FROM bookmarks WHERE id=NEW.bookmark_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
CREATE TRIGGER revision_bookmark_tags_delete AFTER DELETE ON bookmark_tags BEGIN
 INSERT INTO library_revision(owner_id,rev) SELECT owner_id,1 FROM (SELECT owner_id FROM bookmarks WHERE id=OLD.bookmark_id) WHERE true
 ON CONFLICT(owner_id) DO UPDATE SET rev=rev+1;
END;
