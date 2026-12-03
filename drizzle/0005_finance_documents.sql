CREATE TABLE erp_receipt_print (
  id TEXT PRIMARY KEY NOT NULL,
  property_id TEXT NOT NULL,
  book_id TEXT NOT NULL REFERENCES pilot_book(id),
  receipt_number TEXT NOT NULL,
  print_number INTEGER NOT NULL CHECK (print_number >= 1),
  format TEXT NOT NULL CHECK (format IN ('a4', 'thermal')),
  actor TEXT NOT NULL,
  client_key TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  UNIQUE (book_id, receipt_number, print_number),
  UNIQUE (actor, client_key)
);
--> statement-breakpoint
CREATE INDEX erp_receipt_print_property ON erp_receipt_print(property_id, book_id, receipt_number);
--> statement-breakpoint
CREATE TABLE erp_finance_alert (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL REFERENCES pilot_event(id),
  property_id TEXT NOT NULL REFERENCES erp_property(id),
  tenancy_id TEXT NOT NULL,
  recipient TEXT NOT NULL,
  document_number TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('bill', 'receipt', 'correction', 'adjustment')),
  created_at TEXT NOT NULL,
  read_at TEXT,
  UNIQUE (event_id, recipient, document_number, kind)
);
--> statement-breakpoint
CREATE INDEX erp_finance_alert_recipient ON erp_finance_alert(recipient, created_at DESC);
--> statement-breakpoint
CREATE TABLE erp_record_file (
  id TEXT PRIMARY KEY NOT NULL,
  property_id TEXT NOT NULL REFERENCES erp_property(id),
  kind TEXT NOT NULL CHECK (kind IN ('repair', 'spending', 'expense')),
  record_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 716800),
  content_hash TEXT NOT NULL,
  contents_base64 TEXT NOT NULL,
  added_by TEXT NOT NULL,
  added_at TEXT NOT NULL,
  UNIQUE (property_id, kind, record_id, content_hash)
);
--> statement-breakpoint
CREATE INDEX erp_record_file_scope ON erp_record_file(property_id, kind, record_id);
