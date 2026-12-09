-- The Board (motocal.co/board). The Worker also creates these on first use (ensureSchema in src/board.js),
-- so this file is the record of the schema rather than a step anyone has to run.
CREATE TABLE IF NOT EXISTS board_users (id TEXT PRIMARY KEY, handle TEXT NOT NULL, handle_lc TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL, email_lc TEXT NOT NULL UNIQUE, bike TEXT, signature TEXT, created_at TEXT NOT NULL, banned_until TEXT, ip_hash TEXT);
CREATE TABLE IF NOT EXISTS board_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS board_links (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS board_threads (id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'post', user_id TEXT NOT NULL,
  op_post_id TEXT, title TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]', event_id TEXT, created_at TEXT NOT NULL,
  last_at TEXT NOT NULL, last_user_id TEXT, replies INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0, has_route INTEGER NOT NULL DEFAULT 0, photo_count INTEGER NOT NULL DEFAULT 0,
  cover_photo TEXT, listing_type TEXT, price INTEGER, category TEXT, city TEXT, lat REAL, lng REAL,
  sold INTEGER NOT NULL DEFAULT 0, expires_at TEXT);
CREATE TABLE IF NOT EXISTS board_posts (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL,
  quote_id TEXT, route TEXT, photos TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0,
  is_op INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS board_votes (post_id TEXT NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id, kind));
CREATE TABLE IF NOT EXISTS board_flags (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (post_id, user_id));
CREATE TABLE IF NOT EXISTS board_photos (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, post_id TEXT, type TEXT NOT NULL, data BLOB NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS board_settings (k TEXT PRIMARY KEY, v TEXT);
CREATE INDEX IF NOT EXISTS idx_bt_list ON board_threads(kind, hidden, pinned, last_at);
CREATE INDEX IF NOT EXISTS idx_bt_user ON board_threads(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bp_thread ON board_posts(thread_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bp_user ON board_posts(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bv_user ON board_votes(user_id);
CREATE INDEX IF NOT EXISTS idx_bph_user ON board_photos(user_id, created_at);
