CREATE TABLE erp_operations (
  property_id TEXT PRIMARY KEY NOT NULL REFERENCES erp_property(id),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  data_json TEXT NOT NULL CHECK (json_valid(data_json))
);
--> statement-breakpoint
CREATE TABLE erp_operations_event (
  property_id TEXT NOT NULL REFERENCES erp_operations(property_id),
  revision INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  client_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  event_at TEXT NOT NULL,
  summary TEXT NOT NULL,
  target TEXT,
  PRIMARY KEY (property_id, revision),
  UNIQUE (property_id, actor, client_key)
);
--> statement-breakpoint
CREATE TABLE erp_queue_seen (
  subject TEXT NOT NULL,
  task_key TEXT NOT NULL,
  PRIMARY KEY (subject, task_key)
);
