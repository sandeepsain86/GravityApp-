CREATE TABLE IF NOT EXISTS service_job_cancellation_cases (
  id BIGSERIAL PRIMARY KEY,
  service_request_id UUID NOT NULL REFERENCES service_requests(id),
  job_id BIGINT NOT NULL REFERENCES energy_provider.jobs(id),
  case_type TEXT NOT NULL CHECK (case_type IN ('customer', 'provider')),
  initiator_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('awaiting_customer', 'awaiting_payment', 'settled', 'continued', 'disputed', 'expired')
  ),
  previous_job_stage TEXT,
  previous_job_status TEXT,
  previous_request_status TEXT,
  work_completion_percent SMALLINT CHECK (work_completion_percent BETWEEN 0 AND 100),
  settlement_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  work_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (work_amount_paise >= 0),
  diagnosis_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (diagnosis_amount_paise >= 0),
  additional_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (additional_amount_paise >= 0),
  travel_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (travel_amount_paise >= 0),
  gst_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (gst_amount_paise >= 0),
  total_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (total_amount_paise >= 0),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    payment_status IN ('not_required', 'pending', 'processing', 'successful', 'failed', 'refunded')
  ),
  response_deadline_at TIMESTAMPTZ,
  dispute_reason TEXT,
  customer_satisfaction_rating SMALLINT CHECK (customer_satisfaction_rating BETWEEN 1 AND 5),
  customer_feedback TEXT,
  provider_satisfaction_rating SMALLINT CHECK (provider_satisfaction_rating BETWEEN 1 AND 5),
  provider_feedback TEXT,
  provider_penalty_points INTEGER NOT NULL DEFAULT 0 CHECK (provider_penalty_points >= 0),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_service_job_cancellation_active
  ON service_job_cancellation_cases(job_id)
  WHERE status IN ('awaiting_customer', 'awaiting_payment', 'disputed');
CREATE INDEX IF NOT EXISTS idx_service_job_cancellation_request
  ON service_job_cancellation_cases(service_request_id, created_at DESC);

CREATE TABLE IF NOT EXISTS service_job_cancellation_payments (
  id BIGSERIAL PRIMARY KEY,
  cancellation_case_id BIGINT NOT NULL REFERENCES service_job_cancellation_cases(id),
  idempotency_key TEXT NOT NULL,
  transaction_reference TEXT NOT NULL UNIQUE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'successful', 'failed', 'refunded')),
  simulated_result TEXT NOT NULL CHECK (simulated_result IN ('success', 'failure')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  UNIQUE (cancellation_case_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS service_job_cancellation_events (
  id BIGSERIAL PRIMARY KEY,
  cancellation_case_id BIGINT NOT NULL REFERENCES service_job_cancellation_cases(id),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('customer', 'provider', 'system')),
  actor_id TEXT,
  event_type TEXT NOT NULL,
  note TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_service_job_cancellation_events_case
  ON service_job_cancellation_events(cancellation_case_id, created_at);

CREATE TABLE IF NOT EXISTS service_job_expert_assistance (
  id BIGSERIAL PRIMARY KEY,
  job_id BIGINT NOT NULL REFERENCES energy_provider.jobs(id),
  provider_id BIGINT NOT NULL REFERENCES energy_provider.users(id),
  fee_paise BIGINT NOT NULL CHECK (fee_paise >= 0),
  payer TEXT NOT NULL CHECK (payer IN ('platform_demo')),
  status TEXT NOT NULL CHECK (status IN ('requested', 'resolved', 'cancelled')),
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_service_job_expert_assistance_job
  ON service_job_expert_assistance(job_id, created_at DESC);
