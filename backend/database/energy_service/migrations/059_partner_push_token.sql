-- Partner FCM/device tokens were declared in schema but missing on existing databases.
ALTER TABLE energy_provider.users
  ADD COLUMN IF NOT EXISTS push_token TEXT;
