-- "Price reduced" badge: the price before the latest cut, and when the cut became visible.
ALTER TABLE properties
  ADD COLUMN previous_price   numeric(16, 2),
  ADD COLUMN price_dropped_at timestamptz;
