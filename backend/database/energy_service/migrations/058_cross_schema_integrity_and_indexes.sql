-- Enforce customer/partner identity on new writes and add lookup indexes.
-- Existing orphan job rows stay readable; new or updated IDs must resolve.

CREATE OR REPLACE FUNCTION energy_provider.assert_customer_user_id()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.customer_user_id IS NULL OR BTRIM(NEW.customer_user_id) = '' THEN
    RETURN NEW;
  END IF;
  IF NEW.customer_user_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'customer_user_id must be a customer UUID'
      USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users WHERE id = NEW.customer_user_id::uuid
  ) THEN
    RAISE EXCEPTION 'customer_user_id does not match a customer account'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jobs_customer_user_id_guard ON energy_provider.jobs;
CREATE TRIGGER jobs_customer_user_id_guard
BEFORE INSERT OR UPDATE OF customer_user_id ON energy_provider.jobs
FOR EACH ROW
EXECUTE FUNCTION energy_provider.assert_customer_user_id();

CREATE OR REPLACE FUNCTION energy_provider.assert_chat_participants()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND BTRIM(NEW.user_id) <> '' THEN
    IF NEW.user_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'chat user_id must be a customer UUID'
        USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.users WHERE id = NEW.user_id::uuid
    ) THEN
      RAISE EXCEPTION 'chat user_id does not match a customer account'
        USING ERRCODE = '23503';
    END IF;
  END IF;

  IF NEW.partner_id IS NOT NULL AND BTRIM(NEW.partner_id) <> '' THEN
    IF NEW.partner_id !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'chat partner_id must be a partner id'
        USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM energy_provider.users WHERE id = NEW.partner_id::integer
    ) THEN
      RAISE EXCEPTION 'chat partner_id does not match a partner account'
        USING ERRCODE = '23503';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS chat_threads_participant_guard ON energy_provider.chat_threads;
CREATE TRIGGER chat_threads_participant_guard
BEFORE INSERT OR UPDATE OF user_id, partner_id ON energy_provider.chat_threads
FOR EACH ROW
EXECUTE FUNCTION energy_provider.assert_chat_participants();

CREATE OR REPLACE FUNCTION energy_provider.assert_auth_session_user()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.user_id IS NULL OR BTRIM(NEW.user_id) = '' THEN
    RAISE EXCEPTION 'auth_sessions.user_id is required'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.user_id !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'auth_sessions.user_id must be a partner id'
      USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM energy_provider.users WHERE id = NEW.user_id::integer
  ) THEN
    RAISE EXCEPTION 'auth_sessions.user_id does not match a partner account'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS auth_sessions_user_guard ON energy_provider.auth_sessions;
CREATE TRIGGER auth_sessions_user_guard
BEFORE INSERT OR UPDATE OF user_id ON energy_provider.auth_sessions
FOR EACH ROW
EXECUTE FUNCTION energy_provider.assert_auth_session_user();

DO $$
DECLARE
  jobs_table OID := 'energy_provider.jobs'::regclass;
  users_table OID := 'energy_provider.users'::regclass;
  preferred_column SMALLINT;
  user_id_column SMALLINT;
BEGIN
  SELECT attnum INTO preferred_column
  FROM pg_attribute
  WHERE attrelid = jobs_table AND attname = 'preferred_partner_id' AND NOT attisdropped;

  SELECT attnum INTO user_id_column
  FROM pg_attribute
  WHERE attrelid = users_table AND attname = 'id' AND NOT attisdropped;

  IF preferred_column IS NOT NULL AND user_id_column IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = jobs_table
         AND confrelid = users_table
         AND contype = 'f'
         AND conkey = ARRAY[preferred_column]
         AND confkey = ARRAY[user_id_column]
     ) THEN
    ALTER TABLE energy_provider.jobs
      ADD CONSTRAINT jobs_preferred_partner_id_fkey
      FOREIGN KEY (preferred_partner_id)
      REFERENCES energy_provider.users (id)
      ON DELETE SET NULL
      NOT VALID;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_jobs_customer_user
  ON energy_provider.jobs (customer_user_id);

CREATE INDEX IF NOT EXISTS idx_jobs_assigned_status_schedule
  ON energy_provider.jobs (assigned_partner_id, status, scheduled_at);

CREATE INDEX IF NOT EXISTS energy_provider_chat_threads_user_idx
  ON energy_provider.chat_threads (user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS energy_provider_chat_threads_partner_idx
  ON energy_provider.chat_threads (partner_id)
  WHERE partner_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS energy_provider_auth_sessions_user_active_idx
  ON energy_provider.auth_sessions (user_id, expires_at)
  WHERE revoked_at IS NULL;
