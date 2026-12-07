-- Matthias's own edits and additions, made on the site (tortoise → Edit / Add event).
-- data = the fields he set, laid over the event of the same id (events.json or an approved submission);
-- created = 1 for an event he added himself; deleted = 1 hides the event.
CREATE TABLE IF NOT EXISTS edits (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL DEFAULT '{}',
  created INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
