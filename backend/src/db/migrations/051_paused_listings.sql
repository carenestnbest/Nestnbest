-- F4.8: the owner can pause a live listing (hidden from buyers, nothing lost) and resume it later
ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_status_check;
ALTER TABLE properties ADD CONSTRAINT properties_status_check
  CHECK (status IN ('draft', 'in_review', 'live', 'rejected', 'sold', 'rented', 'expired', 'paused'));
