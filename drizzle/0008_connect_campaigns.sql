ALTER TABLE erp_push_job ADD COLUMN campaign_id TEXT;
--> statement-breakpoint
ALTER TABLE erp_push_job ADD COLUMN recipient_id TEXT;
--> statement-breakpoint
CREATE TABLE erp_message_campaign (
  id TEXT PRIMARY KEY NOT NULL,
  property_id TEXT NOT NULL REFERENCES erp_property(id),
  actor TEXT NOT NULL,
  template TEXT NOT NULL,
  locale TEXT NOT NULL CHECK (locale IN ('en','sw','tenant')),
  title_template TEXT NOT NULL,
  body_template TEXT NOT NULL,
  audience_json TEXT NOT NULL CHECK (json_valid(audience_json)),
  status TEXT NOT NULL CHECK (status IN ('draft','preview','delivered','cancelled')),
  snapshot_hash TEXT,
  intended_count INTEGER NOT NULL DEFAULT 0 CHECK (intended_count >= 0),
  eligible_count INTEGER NOT NULL DEFAULT 0 CHECK (eligible_count >= 0),
  excluded_count INTEGER NOT NULL DEFAULT 0 CHECK (excluded_count >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  confirmed_at TEXT
);
--> statement-breakpoint
CREATE INDEX erp_message_campaign_property_created ON erp_message_campaign(property_id, created_at DESC, id DESC);
--> statement-breakpoint
CREATE TABLE erp_message_campaign_recipient (
  campaign_id TEXT NOT NULL REFERENCES erp_message_campaign(id),
  tenancy_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('eligible','excluded','delivered','cancelled')),
  reason TEXT,
  account_count INTEGER NOT NULL DEFAULT 0 CHECK (account_count >= 0),
  rendered_title TEXT,
  rendered_body TEXT,
  notice_id TEXT,
  PRIMARY KEY (campaign_id, tenancy_id)
);
--> statement-breakpoint
CREATE INDEX erp_message_campaign_recipient_status ON erp_message_campaign_recipient(campaign_id, status, tenancy_id);
--> statement-breakpoint
CREATE TABLE erp_message_campaign_attempt (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES erp_message_campaign(id),
  tenancy_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('portal','sms')),
  attempt_no INTEGER NOT NULL CHECK (attempt_no > 0),
  result TEXT NOT NULL CHECK (result IN ('queued','delivered','accepted','failed','skipped')),
  provider_status INTEGER,
  at TEXT NOT NULL,
  UNIQUE (campaign_id, tenancy_id, channel, attempt_no)
);
--> statement-breakpoint
CREATE INDEX erp_message_campaign_attempt_campaign ON erp_message_campaign_attempt(campaign_id, at DESC);
--> statement-breakpoint
CREATE TABLE erp_push_delivery (
  alert_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  subject TEXT NOT NULL,
  property_id TEXT NOT NULL REFERENCES erp_property(id),
  campaign_id TEXT,
  recipient_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued','processing','accepted','failed','expired')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  provider_status INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (alert_id, endpoint)
);
--> statement-breakpoint
CREATE INDEX erp_push_delivery_campaign ON erp_push_delivery(campaign_id, status);
