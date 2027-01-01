ALTER TABLE sessions ADD COLUMN IF NOT EXISTS role VARCHAR(64);
UPDATE sessions SET role = 'customer' WHERE role IS NULL;
ALTER TABLE sessions ALTER COLUMN role SET NOT NULL;
ALTER TABLE otp_verifications ADD COLUMN IF NOT EXISTS blocked_until TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS otp_guards (
  key VARCHAR(255) PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  reset_at TIMESTAMPTZ NOT NULL,
  blocked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS otp_guards_blocked_idx ON otp_guards (blocked_until);
