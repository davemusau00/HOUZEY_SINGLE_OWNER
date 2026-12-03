CREATE TABLE erp_property (
  id TEXT PRIMARY KEY NOT NULL,
  owner_subject TEXT NOT NULL,
  created_at TEXT NOT NULL,
  settings_json TEXT NOT NULL CHECK (json_valid(settings_json)),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  client_key TEXT,
  fingerprint TEXT,
  UNIQUE (owner_subject, client_key)
);
--> statement-breakpoint
ALTER TABLE pilot_book ADD COLUMN property_id TEXT REFERENCES erp_property(id);
--> statement-breakpoint
CREATE INDEX pilot_book_property ON pilot_book(property_id);
--> statement-breakpoint
CREATE UNIQUE INDEX pilot_book_property_period ON pilot_book(property_id, json_extract(state_json, '$.config.period'));
