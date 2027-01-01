CREATE TABLE sessions(init_hash TEXT PRIMARY KEY,owner_id TEXT NOT NULL,bearer TEXT UNIQUE,proof TEXT,expires INTEGER NOT NULL);
CREATE INDEX session_expiry ON sessions(expires);
CREATE TABLE opens(id INTEGER PRIMARY KEY,owner_id TEXT NOT NULL,bookmark_id INTEGER REFERENCES bookmarks ON DELETE CASCADE,opened INTEGER NOT NULL);
CREATE INDEX opened_at ON opens(owner_id,opened);
CREATE TABLE previews(owner_id TEXT,digest TEXT,expires INTEGER NOT NULL,PRIMARY KEY(owner_id,digest));
