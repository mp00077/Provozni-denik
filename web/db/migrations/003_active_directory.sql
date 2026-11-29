ALTER TABLE app_users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE app_users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'local' CHECK(auth_provider IN ('local','ad'));
ALTER TABLE app_users ADD COLUMN directory_upn TEXT;
ALTER TABLE app_users ADD COLUMN session_revision TEXT NOT NULL DEFAULT gen_random_uuid()::text;
ALTER TABLE app_users ADD CONSTRAINT account_credentials CHECK(
  (auth_provider='local' AND password_hash IS NOT NULL AND directory_upn IS NULL)
  OR (auth_provider='ad' AND password_hash IS NULL AND directory_upn IS NOT NULL));
CREATE UNIQUE INDEX unique_directory_upn ON app_users(lower(directory_upn)) WHERE directory_upn IS NOT NULL;
