-- Feature 6: buyer account (SRS module M8) — shortlist and recently viewed

CREATE TABLE shortlists (
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, property_id)
);

CREATE TABLE recent_views (
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  viewed_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, property_id)
);

CREATE INDEX recent_views_user_idx ON recent_views (user_id, viewed_at DESC);
