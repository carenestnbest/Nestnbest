-- Every price a listing has been shown at on the site, with the day it started (F3.12).
-- A row is added when a listing goes live for the first time and each time its public price changes.
CREATE TABLE property_price_history (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  amount      numeric NOT NULL,
  shown_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX property_price_history_idx ON property_price_history (property_id, shown_at);

-- Listings already on the site: the earlier price where a recent cut is remembered, then the price shown now
INSERT INTO property_price_history (property_id, amount, shown_at)
SELECT id, previous_price, coalesce(published_at, created_at) FROM properties
WHERE shown_price IS NOT NULL AND previous_price IS NOT NULL AND price_dropped_at IS NOT NULL;
INSERT INTO property_price_history (property_id, amount, shown_at)
SELECT id, shown_price, CASE WHEN previous_price IS NOT NULL AND price_dropped_at IS NOT NULL THEN price_dropped_at ELSE coalesce(published_at, created_at) END
FROM properties WHERE shown_price IS NOT NULL;
