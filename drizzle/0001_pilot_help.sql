CREATE TABLE pilot_learning (
  subject TEXT NOT NULL,
  item_key TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  position INTEGER NOT NULL CHECK (position >= 0),
  completed INTEGER NOT NULL CHECK (completed IN (0,1)),
  snoozed_until TEXT,
  PRIMARY KEY (subject, item_key, version)
);
--> statement-breakpoint
CREATE TABLE pilot_procedure (
  id TEXT NOT NULL,
  book_id TEXT NOT NULL REFERENCES pilot_book(id),
  revision INTEGER NOT NULL CHECK (revision >= 0),
  status TEXT NOT NULL CHECK (status IN ('draft','in_review','published')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  review_note TEXT,
  published_title TEXT,
  published_body TEXT,
  published_at TEXT,
  CHECK ((published_title IS NULL AND published_body IS NULL AND published_at IS NULL) OR
    (published_title IS NOT NULL AND published_body IS NOT NULL AND published_at IS NOT NULL)),
  CHECK (status <> 'published' OR published_at IS NOT NULL),
  PRIMARY KEY (book_id, id)
);
--> statement-breakpoint
CREATE INDEX pilot_procedure_book_updated ON pilot_procedure(book_id, updated_at DESC);
