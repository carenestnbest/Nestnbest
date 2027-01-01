-- Wording of the main emails, changed by an admin (F15.4). An email with no row here uses the
-- wording written in the code.
CREATE TABLE email_templates (
  key        text PRIMARY KEY,
  subject    text NOT NULL,
  body       text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users (id) ON DELETE SET NULL
);

-- Every alert email to an account (the kinds a person can switch off) is written here (F15.5):
-- it is how we count a person's emails in a day, and where an email waits through the night.
CREATE TABLE email_outbox (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  to_email   text NOT NULL,
  subject    text NOT NULL,
  body       text NOT NULL,
  stop_link  text,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Set for an email written during quiet hours: it goes out at this time
  send_after timestamptz,
  sent_at    timestamptz
);
CREATE INDEX email_outbox_user_idx ON email_outbox (user_id, created_at DESC);
CREATE INDEX email_outbox_waiting_idx ON email_outbox (send_after) WHERE sent_at IS NULL;
