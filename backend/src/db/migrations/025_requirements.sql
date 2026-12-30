-- Buyer requirements (SRS module M6): a buyer says what they are looking for, and listers who
-- have something suitable answer. The buyer's phone and email are never shown to listers.
CREATE TABLE requirements (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  listing_for  text NOT NULL CHECK (listing_for IN ('sale', 'rent')),
  category     text NOT NULL CHECK (category IN ('residential', 'commercial', 'industrial', 'land', 'pg')),
  city         text NOT NULL,
  locality     text,                       -- preferred areas, as the buyer wrote them
  bedrooms     smallint,                   -- at least this many; null when it does not matter
  budget_max   numeric(16, 2) NOT NULL,    -- in rupees: the full price, or the rent per month
  note         text,
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX requirements_open_idx ON requirements (created_at DESC) WHERE status = 'open';
CREATE INDEX requirements_user_idx ON requirements (user_id);

-- A lister's answer. One per lister per requirement.
CREATE TABLE requirement_responses (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requirement_id uuid NOT NULL REFERENCES requirements (id) ON DELETE CASCADE,
  lister_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  property_id    uuid REFERENCES properties (id) ON DELETE SET NULL,
  message        text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (requirement_id, lister_id)
);
CREATE INDEX requirement_responses_lister_idx ON requirement_responses (lister_id, created_at DESC);
