-- Moto Cal D1 schema (applied to the "motocal" database on 2026-12-05).
-- Events themselves live in public/data/events.json, written by the daily scout.
CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'waiting',          -- waiting | approved | rejected
  title TEXT NOT NULL,
  type TEXT NOT NULL,
  dates TEXT NOT NULL,                             -- JSON: start, end, startTime, endTime, meetup, destination, free, lat, lng, grassroots, summary
  venue TEXT,
  city TEXT NOT NULL,
  region TEXT,
  address TEXT,
  admission TEXT,
  organizer TEXT,
  organizer_instagram TEXT,
  website TEXT,
  ticket_url TEXT,
  flyer_url TEXT,
  description TEXT,
  tags TEXT,                                       -- JSON array of tag ids
  email TEXT NOT NULL,                             -- set to '[deleted]' a year after the event
  instagram TEXT NOT NULL,
  is_organizer INTEGER NOT NULL DEFAULT 0,
  flyer_permission INTEGER NOT NULL DEFAULT 0,
  credit_opt_in INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  ip_hash TEXT,                                    -- salted daily, for rate limits only
  reviewed_at TEXT,
  review_note TEXT,
  merged INTEGER NOT NULL DEFAULT 0                -- 1 once the scout has folded it into events.json
);
CREATE TABLE IF NOT EXISTS submitters (
  email TEXT PRIMARY KEY,
  instagram TEXT,
  approved_count INTEGER NOT NULL DEFAULT 0,
  trusted INTEGER NOT NULL DEFAULT 0,              -- trusted after 3 approved events
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  event_id TEXT NOT NULL,
  message TEXT NOT NULL,
  contact TEXT,
  state TEXT NOT NULL DEFAULT 'open',              -- open | remove (hidden, awaiting review) | removed | restored | done
  ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS idx_submissions_state ON submissions(state);
CREATE INDEX IF NOT EXISTS idx_submissions_ip ON submissions(ip_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_reports_state ON reports(state);
