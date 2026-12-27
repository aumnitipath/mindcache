CREATE TABLE folders(id INTEGER PRIMARY KEY AUTOINCREMENT,owner_id TEXT NOT NULL,name TEXT NOT NULL,parent_id INTEGER REFERENCES folders(id),version INTEGER NOT NULL DEFAULT 1);
CREATE UNIQUE INDEX folder_path ON folders(owner_id,ifnull(parent_id,0),name);
CREATE TABLE bookmarks(
 id INTEGER PRIMARY KEY AUTOINCREMENT,owner_id TEXT NOT NULL,original_url TEXT NOT NULL,canonical_url TEXT NOT NULL,
 title TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',folder_id INTEGER NOT NULL REFERENCES folders(id),
 favorite INTEGER NOT NULL DEFAULT 0,is_read INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,deleted_at INTEGER,
 version INTEGER NOT NULL DEFAULT 1,source TEXT NOT NULL DEFAULT 'rule',public_title TEXT,description TEXT,summary TEXT,
 stamp TEXT NOT NULL, UNIQUE(owner_id,canonical_url));
CREATE INDEX stamp_lookup ON bookmarks(owner_id,stamp);
CREATE INDEX recent ON bookmarks(owner_id,deleted_at,id DESC);
CREATE INDEX unread ON bookmarks(owner_id,deleted_at,is_read,created_at);
CREATE INDEX saved ON bookmarks(owner_id,created_at);
CREATE INDEX folder_items ON bookmarks(owner_id,folder_id,id DESC);
CREATE INDEX favorites ON bookmarks(owner_id,favorite,deleted_at,id DESC);
CREATE TABLE tags(id INTEGER PRIMARY KEY,owner_id TEXT NOT NULL,name TEXT NOT NULL,UNIQUE(owner_id,name));
CREATE TABLE bookmark_tags(bookmark_id INTEGER REFERENCES bookmarks ON DELETE CASCADE,tag_id INTEGER REFERENCES tags,PRIMARY KEY(bookmark_id,tag_id));
CREATE INDEX by_tag ON bookmark_tags(tag_id,bookmark_id);
CREATE TABLE processed_updates(update_id INTEGER PRIMARY KEY,nonce TEXT NOT NULL,created_at INTEGER NOT NULL);
CREATE TABLE settings(owner_id TEXT PRIMARY KEY,provider TEXT,epoch INTEGER DEFAULT 0,enabled INTEGER DEFAULT 0,auto INTEGER DEFAULT 0,reason TEXT,conversation TEXT,ttl INTEGER);
CREATE TABLE jobs(job_key TEXT PRIMARY KEY,owner_id TEXT NOT NULL,kind TEXT NOT NULL,payload TEXT NOT NULL,due INTEGER NOT NULL,lease INTEGER DEFAULT 0,attempts INTEGER DEFAULT 0,state TEXT DEFAULT 'pending',worker TEXT);
CREATE INDEX due_jobs ON jobs(owner_id,state,due);
CREATE TABLE ai_usage(request_id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,day TEXT NOT NULL,month TEXT NOT NULL,cost INTEGER NOT NULL,status TEXT NOT NULL);
CREATE INDEX ai_day ON ai_usage(owner_id,day);
CREATE INDEX ai_month ON ai_usage(owner_id,month);
CREATE TABLE ai_cache(owner_id TEXT,hash TEXT,result TEXT NOT NULL,PRIMARY KEY(owner_id,hash));
CREATE TABLE suggestions(bookmark_id INTEGER PRIMARY KEY REFERENCES bookmarks ON DELETE CASCADE,version INTEGER,result TEXT NOT NULL);
