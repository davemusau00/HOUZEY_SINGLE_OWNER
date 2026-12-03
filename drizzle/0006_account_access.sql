CREATE TABLE erp_login_account (
  subject TEXT PRIMARY KEY NOT NULL,
  workspace_subject TEXT NOT NULL REFERENCES erp_login_account(subject),
  phone TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  authority TEXT NOT NULL CHECK (authority IN ('owner','tech','member')),
  status TEXT NOT NULL CHECK (status IN ('invited','active','suspended')),
  verifier TEXT,
  auth_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_change TEXT NOT NULL,
  CHECK ((authority='owner')=(workspace_subject=subject)),
  CHECK (status='invited' OR verifier IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX erp_login_account_workspace ON erp_login_account(workspace_subject,name);
--> statement-breakpoint
CREATE TABLE erp_login_session (
  token_hash TEXT PRIMARY KEY NOT NULL,
  subject TEXT NOT NULL REFERENCES erp_login_account(subject),
  auth_version INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX erp_login_session_subject ON erp_login_session(subject);
--> statement-breakpoint
CREATE INDEX erp_login_session_expiry ON erp_login_session(expires_at);
--> statement-breakpoint
CREATE TABLE erp_login_recovery (
  id TEXT PRIMARY KEY NOT NULL,
  subject TEXT NOT NULL REFERENCES erp_login_account(subject),
  kind TEXT NOT NULL CHECK (kind IN ('activation','reset')),
  status TEXT NOT NULL CHECK (status IN ('requested','issued','declined','used','expired')),
  requested_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  token_hash TEXT UNIQUE,
  reviewed_by TEXT REFERENCES erp_login_account(subject),
  reviewed_at TEXT,
  review_note TEXT,
  completion_id TEXT
);
--> statement-breakpoint
CREATE UNIQUE INDEX erp_login_one_open_recovery ON erp_login_recovery(subject,kind) WHERE status IN ('requested','issued');
--> statement-breakpoint
CREATE TABLE erp_login_audit (
  id TEXT PRIMARY KEY NOT NULL,
  subject TEXT NOT NULL REFERENCES erp_login_account(subject),
  actor TEXT REFERENCES erp_login_account(subject),
  action TEXT NOT NULL,
  detail TEXT,
  at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX erp_login_audit_subject ON erp_login_audit(subject,at DESC);
--> statement-breakpoint
CREATE TABLE erp_login_throttle (
  bucket TEXT PRIMARY KEY NOT NULL,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX erp_login_throttle_expiry ON erp_login_throttle(expires);
