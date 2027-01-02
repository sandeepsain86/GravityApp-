-- Booking labels, search indexes, start OTP, unreachable proof, warranty/rebook, partner offer penalty.

UPDATE service_request_statuses
SET name = 'Booking received'
WHERE code = 'searching';

UPDATE service_request_statuses
SET name = 'Partner assigned'
WHERE code = 'assigned';

CREATE INDEX IF NOT EXISTS service_requests_company_status_created_idx
  ON service_requests (company_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS service_requests_created_at_idx
  ON service_requests (created_at DESC);

ALTER TABLE energy_provider.jobs
  ADD COLUMN IF NOT EXISTS start_otp_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS start_otp_latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS start_otp_longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS start_otp_accuracy_m DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS customer_unreachable_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS customer_unreachable_latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS customer_unreachable_longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS customer_unreachable_accuracy_m DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS preferred_partner_id INTEGER,
  ADD COLUMN IF NOT EXISTS parent_job_id INTEGER,
  ADD COLUMN IF NOT EXISTS booking_kind VARCHAR(24) NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS warranty_until TIMESTAMPTZ;

ALTER TABLE energy_provider.users
  ADD COLUMN IF NOT EXISTS offer_penalty_points INTEGER NOT NULL DEFAULT 0;

ALTER TABLE energy_provider.job_quotes
  ADD COLUMN IF NOT EXISTS material_photo_ref TEXT,
  ADD COLUMN IF NOT EXISTS material_bill_ref TEXT;

CREATE INDEX IF NOT EXISTS energy_provider_jobs_status_created_idx
  ON energy_provider.jobs (status, created_at DESC);

CREATE INDEX IF NOT EXISTS energy_provider_jobs_assigned_status_idx
  ON energy_provider.jobs (assigned_partner_id, status);

CREATE INDEX IF NOT EXISTS energy_provider_jobs_preferred_partner_idx
  ON energy_provider.jobs (preferred_partner_id)
  WHERE preferred_partner_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS energy_provider_users_offer_penalty_idx
  ON energy_provider.users (offer_penalty_points);
