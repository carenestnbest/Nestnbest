-- A few limits the admin can change from the admin panel without touching the server (F16.11).
-- A setting with no row here uses the value from the .env file (or the built-in one).
CREATE TABLE site_settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users (id) ON DELETE SET NULL
);
