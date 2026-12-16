ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS priority_level VARCHAR(16) NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS priority_offer INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS requested_within_hours SMALLINT;

ALTER TABLE IF EXISTS energy_provider.jobs
  ADD COLUMN IF NOT EXISTS priority_surcharge NUMERIC(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS energy_provider.job_quotes
  ADD COLUMN IF NOT EXISTS priority_surcharge NUMERIC(12, 2) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'service_requests_priority_check'
      AND conrelid = 'service_requests'::regclass
  ) THEN
    ALTER TABLE service_requests
      ADD CONSTRAINT service_requests_priority_check CHECK (
        (priority_level = 'standard' AND priority_offer = 0 AND requested_within_hours IS NULL)
        OR (priority_level = 'critical'
          AND priority_offer BETWEEN 200 AND 700
          AND (priority_offer = 700 OR (priority_offer - 200) % 30 = 0)
          AND requested_within_hours IS NULL)
        OR (priority_level = 'urgent'
          AND priority_offer BETWEEN 120 AND 700
          AND (priority_offer = 700 OR (priority_offer - 120) % 30 = 0)
          AND requested_within_hours IN (2, 5))
      );
  END IF;
END $$;
