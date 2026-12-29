-- Price-drop alerts (SRS module M8): the price buyers last saw while the listing was live.
-- When a listing goes live again at a lower price, the people who saved it are told.
ALTER TABLE properties ADD COLUMN shown_price numeric(16, 2);
UPDATE properties SET shown_price = price_amount WHERE published_at IS NOT NULL;
