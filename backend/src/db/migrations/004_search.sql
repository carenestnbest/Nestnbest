-- Feature 4: public search (SRS module M2)

-- Owners enter areas in different units. This column holds the area in square feet, so all listings
-- can be filtered and sorted together. Built-up area is used when given, otherwise super area.
-- One bigha is counted as 27,225 sq.ft (3,025 sq.yard), the usual size in western Uttar Pradesh.
ALTER TABLE properties ADD COLUMN area_sqft numeric(18, 2) GENERATED ALWAYS AS (
  coalesce(built_up_area, super_area) * CASE area_unit
    WHEN 'sq.yard' THEN 9
    WHEN 'sq.m' THEN 10.7639
    WHEN 'acre' THEN 43560
    WHEN 'bigha' THEN 27225
    ELSE 1
  END
) STORED;

-- Newest live listings first is the most common query on the site
CREATE INDEX properties_live_newest_idx ON properties (published_at DESC) WHERE status = 'live';
