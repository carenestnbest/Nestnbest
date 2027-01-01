-- Messages between a buyer and a lister, inside the website. A conversation belongs to one lead
-- (one buyer and one listing or project), so it starts only after the buyer made contact.
CREATE TABLE lead_messages (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id    uuid NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
  sender_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- When the other person opened the conversation after this message
  read_at    timestamptz
);
CREATE INDEX lead_messages_lead_idx ON lead_messages (lead_id, created_at);
CREATE INDEX lead_messages_unread_idx ON lead_messages (lead_id) WHERE read_at IS NULL;
