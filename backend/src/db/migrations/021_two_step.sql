-- Two-step login (SRS module M1): after the password, a 6-digit code from an authenticator app.
ALTER TABLE users
  ADD COLUMN totp_secret       text,          -- the shared key, encrypted; set when setup starts
  ADD COLUMN totp_enabled_at   timestamptz,   -- null until the first code has been confirmed
  ADD COLUMN totp_last_step    bigint,        -- the last 30-second step used, so a code cannot be used twice
  ADD COLUMN totp_failures     integer NOT NULL DEFAULT 0,
  ADD COLUMN totp_locked_until timestamptz;

-- One-time backup codes for when the phone is lost. Only their hashes are kept.
CREATE TABLE two_step_backup_codes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_hash  text NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX two_step_backup_codes_user_idx ON two_step_backup_codes (user_id);
