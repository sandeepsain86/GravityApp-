CREATE TABLE IF NOT EXISTS request_idempotency (
  key TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  response_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS request_idempotency_created_idx ON request_idempotency(created_at);
