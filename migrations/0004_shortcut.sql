ALTER TABLE bookmarks ADD COLUMN capture_source TEXT;
ALTER TABLE bookmarks ADD COLUMN original_content TEXT;
CREATE TABLE shortcut_tokens (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL CHECK(scope='shortcut:save'),
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  window_start INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX shortcut_active ON shortcut_tokens(user_id,scope) WHERE revoked_at IS NULL;
