CREATE TABLE IF NOT EXISTS staff_access (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  display_name TEXT NOT NULL,
  active INTEGER NOT NULL CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS staff_access_audit (
  event_id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT NOT NULL,
  target_email TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('register','enable','disable')),
  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
