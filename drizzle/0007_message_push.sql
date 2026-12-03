CREATE TABLE erp_push_subscription (
  endpoint TEXT PRIMARY KEY NOT NULL,
  subject TEXT NOT NULL REFERENCES erp_login_account(subject),
  auth_version INTEGER NOT NULL,
  session_hash TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  expires_at TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX erp_push_subscription_subject ON erp_push_subscription(subject);
--> statement-breakpoint
CREATE INDEX erp_push_subscription_session ON erp_push_subscription(session_hash);
--> statement-breakpoint
CREATE TABLE erp_push_job (
  alert_id TEXT NOT NULL,
  endpoint TEXT NOT NULL REFERENCES erp_push_subscription(endpoint) ON DELETE CASCADE,
  subject TEXT NOT NULL REFERENCES erp_login_account(subject),
  property_id TEXT NOT NULL REFERENCES erp_property(id),
  view TEXT NOT NULL CHECK (view IN ('inbox', 'portal')),
  target TEXT NOT NULL,
  created_at TEXT NOT NULL,
  next_attempt_at TEXT NOT NULL,
  claimed_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  PRIMARY KEY (alert_id, endpoint)
);
--> statement-breakpoint
CREATE INDEX erp_push_job_due ON erp_push_job(next_attempt_at) WHERE claimed_at IS NULL;
--> statement-breakpoint
CREATE INDEX erp_push_job_endpoint ON erp_push_job(endpoint);
--> statement-breakpoint
CREATE TRIGGER erp_push_revoke_account
AFTER UPDATE OF auth_version, status ON erp_login_account
WHEN NEW.auth_version <> OLD.auth_version OR NEW.status <> 'active'
BEGIN
  DELETE FROM erp_push_subscription WHERE subject = NEW.subject;
END;
