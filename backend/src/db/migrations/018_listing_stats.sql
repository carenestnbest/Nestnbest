-- Listing statistics for owners (SRS module M3): views counted per day, so the owner can see a trend.
-- properties.views stays the all-time total; this table only knows the days since this update.
CREATE TABLE property_daily_views (
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  day         date NOT NULL,              -- the day in India time
  views       integer NOT NULL DEFAULT 0,
  PRIMARY KEY (property_id, day)
);
