CREATE TABLE erp_register_import (
  id TEXT PRIMARY KEY NOT NULL,
  property_id TEXT NOT NULL REFERENCES erp_property(id),
  period TEXT NOT NULL,
  filename TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  contents TEXT NOT NULL,
  imported_by TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  units_added INTEGER NOT NULL,
  leases_added INTEGER NOT NULL,
  UNIQUE (property_id, period, content_hash)
);
--> statement-breakpoint
CREATE INDEX erp_register_import_recent ON erp_register_import(property_id, imported_at DESC);
--> statement-breakpoint
CREATE TABLE erp_checklist_template (
  id TEXT PRIMARY KEY NOT NULL,
  property_id TEXT NOT NULL REFERENCES erp_property(id),
  title TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  assignee TEXT NOT NULL,
  cadence TEXT NOT NULL CHECK (cadence IN ('once', 'daily', 'weekly')),
  starts_on TEXT NOT NULL,
  stopped_on TEXT,
  items_json TEXT NOT NULL CHECK (json_valid(items_json)),
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX erp_checklist_property ON erp_checklist_template(property_id, assignee, stopped_on);
--> statement-breakpoint
CREATE TABLE erp_checklist_run (
  template_id TEXT NOT NULL REFERENCES erp_checklist_template(id),
  due_on TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'review', 'returned', 'approved')),
  responses_json TEXT NOT NULL CHECK (json_valid(responses_json)),
  history_json TEXT NOT NULL CHECK (json_valid(history_json)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (template_id, due_on)
);
--> statement-breakpoint
CREATE INDEX erp_checklist_run_status ON erp_checklist_run(template_id, status, due_on DESC);
--> statement-breakpoint
CREATE TABLE erp_meter_reading (
  id TEXT PRIMARY KEY NOT NULL,
  property_id TEXT NOT NULL REFERENCES erp_property(id),
  unit_id TEXT NOT NULL,
  meter_code TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('water', 'electricity')),
  period TEXT NOT NULL,
  observed_on TEXT NOT NULL,
  previous_value INTEGER NOT NULL CHECK (previous_value >= 0),
  current_value INTEGER NOT NULL CHECK (current_value >= 0),
  status TEXT NOT NULL CHECK (status IN ('review', 'approved', 'returned')),
  details_json TEXT NOT NULL CHECK (json_valid(details_json)),
  history_json TEXT NOT NULL CHECK (json_valid(history_json)),
  recorded_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (property_id, unit_id, meter_code, kind, period)
);
--> statement-breakpoint
CREATE INDEX erp_meter_property ON erp_meter_reading(property_id, status, period DESC);
