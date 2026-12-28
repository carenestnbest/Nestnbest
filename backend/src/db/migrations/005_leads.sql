-- Feature 5: enquiries and leads (SRS module M7)

-- One row per buyer and listing, however many times that buyer gets in touch.
-- It records each way they made contact, and the owner's follow-up.
CREATE TABLE leads (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Kept when the listing is deleted, so the owner does not lose the buyer's details
  property_id     uuid REFERENCES properties (id) ON DELETE SET NULL,
  property_title  text NOT NULL,
  owner_id        uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  buyer_id        uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  buyer_name      text NOT NULL,
  buyer_phone     text,
  message         text,
  enquired_at     timestamptz,           -- sent the enquiry form
  phone_viewed_at timestamptz,           -- opened the phone number
  whatsapp_at     timestamptz,           -- opened WhatsApp
  status          text NOT NULL DEFAULT 'new'
                  CHECK (status IN ('new', 'contacted', 'visit_planned', 'closed', 'lost')),
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, buyer_id)
);

CREATE INDEX leads_owner_idx ON leads (owner_id, updated_at DESC);
CREATE INDEX leads_buyer_idx ON leads (buyer_id, created_at DESC);

-- Listings reported by users (F3.14). One report per user and listing.
CREATE TABLE property_reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  reason      text NOT NULL
              CHECK (reason IN ('sold_or_rented', 'wrong_info', 'fake', 'duplicate', 'broker_as_owner', 'other')),
  details     text,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, reporter_id)
);

CREATE INDEX property_reports_status_idx ON property_reports (status, created_at);
