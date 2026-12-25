ALTER TABLE service_job_cancellation_cases
  ADD COLUMN IF NOT EXISTS deferred_amount_paise BIGINT NOT NULL DEFAULT 0
    CHECK (deferred_amount_paise >= 0);

ALTER TABLE energy_provider.jobs
  ADD COLUMN IF NOT EXISTS cancellation_recovery_amount NUMERIC(12, 2) NOT NULL DEFAULT 0
    CHECK (cancellation_recovery_amount >= 0);

ALTER TABLE energy_provider.job_quotes
  ADD COLUMN IF NOT EXISTS cancellation_recovery_amount NUMERIC(12, 2) NOT NULL DEFAULT 0
    CHECK (cancellation_recovery_amount >= 0);

CREATE TABLE IF NOT EXISTS service_cancellation_recovery_balances (
  id BIGSERIAL PRIMARY KEY,
  cancellation_case_id BIGINT NOT NULL UNIQUE
    REFERENCES service_job_cancellation_cases(id),
  company_id UUID NOT NULL REFERENCES companies(id),
  customer_id UUID NOT NULL REFERENCES customers(id),
  source_job_id BIGINT NOT NULL REFERENCES energy_provider.jobs(id),
  provider_id BIGINT NOT NULL REFERENCES energy_provider.users(id),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  provider_amount_paise BIGINT NOT NULL CHECK (provider_amount_paise >= 0),
  recovered_paise BIGINT NOT NULL DEFAULT 0
    CHECK (recovered_paise BETWEEN 0 AND amount_paise),
  provider_recovered_paise BIGINT NOT NULL DEFAULT 0
    CHECK (provider_recovered_paise BETWEEN 0 AND provider_amount_paise),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_cancellation_recovery_company
  ON service_cancellation_recovery_balances(company_id, created_at, id);

CREATE TABLE IF NOT EXISTS service_cancellation_recovery_installments (
  id BIGSERIAL PRIMARY KEY,
  balance_id BIGINT NOT NULL REFERENCES service_cancellation_recovery_balances(id),
  service_request_id UUID NOT NULL REFERENCES service_requests(id),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  provider_amount_paise BIGINT NOT NULL CHECK (provider_amount_paise >= 0),
  status TEXT NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'paid', 'released')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ,
  UNIQUE (balance_id, service_request_id)
);

CREATE INDEX IF NOT EXISTS idx_service_cancellation_recovery_installments_request
  ON service_cancellation_recovery_installments(service_request_id, status);
