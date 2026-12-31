-- One row per signed-in device (F1.8), so a person can see where their account is open and sign
-- a device out. Deleting a row signs that device out.
CREATE TABLE user_sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  user_agent   text,           -- what the browser called itself, to show "Chrome on Windows"
  ip           text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX user_sessions_user_idx ON user_sessions (user_id, last_seen_at DESC);
