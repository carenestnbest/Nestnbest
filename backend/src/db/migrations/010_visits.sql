-- Visit booking (SRS module M9): a buyer asks to see a property at a date and time

CREATE TABLE visits (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id    uuid REFERENCES properties (id) ON DELETE SET NULL,
  property_title text NOT NULL,                -- kept so the visit still reads well if the listing is deleted
  owner_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  buyer_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  buyer_name     text NOT NULL,
  buyer_phone    text,
  visit_at       timestamptz NOT NULL,         -- the time asked for, or the time the lister suggested instead
  note           text,                         -- from the buyer
  owner_note     text,                         -- from the lister, shown to the buyer
  -- requested: waiting for the lister      proposed: the lister suggested another time, waiting for the buyer
  status         text NOT NULL DEFAULT 'requested'
                 CHECK (status IN ('requested', 'proposed', 'confirmed', 'declined', 'cancelled', 'completed')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- One open visit per buyer and listing
CREATE UNIQUE INDEX visits_one_open_key ON visits (property_id, buyer_id) WHERE status IN ('requested', 'proposed', 'confirmed');
CREATE INDEX visits_owner_idx ON visits (owner_id, visit_at);
CREATE INDEX visits_buyer_idx ON visits (buyer_id, visit_at);
