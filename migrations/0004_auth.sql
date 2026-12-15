-- Passwords and text-code sign-in for the board. The Worker also creates these on first use (ensureSchema in
-- src/board.js), so this file is the record of the schema rather than a step anyone has to run.
-- board_auth is kept out of the weekly backup on purpose: password hashes and phone numbers stay in one place.
CREATE TABLE IF NOT EXISTS board_auth (user_id TEXT PRIMARY KEY, pass TEXT, pass_at TEXT, phone TEXT UNIQUE, phone_at TEXT);
CREATE TABLE IF NOT EXISTS board_tries (k TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_btr ON board_tries(k, at);
-- How a session was started (signup, password, email, sms, device) and what a one-time link is for (device, email).
ALTER TABLE board_sessions ADD COLUMN via TEXT;
ALTER TABLE board_links ADD COLUMN kind TEXT;
