ALTER TABLE energy_provider.partner_applications
  ADD COLUMN IF NOT EXISTS service_area_details JSONB;
