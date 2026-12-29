-- Saved searches and alerts (SRS module M8): a buyer keeps a search and hears about new matches

CREATE TABLE saved_searches (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name          text NOT NULL,                       -- e.g. "Buy · Noida · 3 BHK · Under ₹1 Cr"
  query         text NOT NULL,                       -- the search page address after the "?", e.g. type=buy&city=Noida
  alerts        boolean NOT NULL DEFAULT true,       -- email me when new listings match
  last_seen_at  timestamptz NOT NULL DEFAULT now(),  -- listings published after this count as "new" on the account page
  last_alert_at timestamptz NOT NULL DEFAULT now(),  -- listings published after this go into the next email
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, query)
);
