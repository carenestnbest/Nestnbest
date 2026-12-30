-- Featured listings (SRS module M16): the team can put a live listing in front for a number of days.
ALTER TABLE properties ADD COLUMN featured_until timestamptz;
CREATE INDEX properties_featured_idx ON properties (featured_until) WHERE featured_until IS NOT NULL;
