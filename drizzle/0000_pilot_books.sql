CREATE TABLE pilot_book (
  id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  state_json TEXT NOT NULL CHECK (json_valid(state_json))
);
--> statement-breakpoint
CREATE TABLE pilot_member (
  book_id TEXT NOT NULL REFERENCES pilot_book(id),
  subject TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','reviewer')),
  PRIMARY KEY (book_id, subject)
);
--> statement-breakpoint
CREATE UNIQUE INDEX pilot_book_owner ON pilot_member(book_id) WHERE role='owner';
--> statement-breakpoint
CREATE INDEX pilot_member_subject ON pilot_member(subject, book_id);
--> statement-breakpoint
CREATE TABLE pilot_event (
  id TEXT PRIMARY KEY NOT NULL,
  book_id TEXT NOT NULL REFERENCES pilot_book(id),
  revision INTEGER NOT NULL CHECK (revision >= 0),
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  client_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  event_at TEXT NOT NULL,
  summary TEXT NOT NULL,
  file_name TEXT,
  file_contents TEXT,
  file_source TEXT,
  data_json TEXT CHECK (data_json IS NULL OR json_valid(data_json)),
  UNIQUE(book_id, revision),
  UNIQUE(book_id, actor, client_key),
  CHECK ((file_name IS NULL AND file_contents IS NULL AND file_source IS NULL) OR
    (file_name IS NOT NULL AND file_contents IS NOT NULL AND file_source IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX pilot_creations ON pilot_event(actor, client_key) WHERE action = 'create';
--> statement-breakpoint
CREATE TRIGGER pilot_event_no_update BEFORE UPDATE ON pilot_event
BEGIN SELECT RAISE(ABORT, 'Pilot events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER pilot_event_no_delete BEFORE DELETE ON pilot_event
BEGIN SELECT RAISE(ABORT, 'Pilot events are immutable'); END;
