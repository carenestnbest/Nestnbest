-- Reviews of builders and consultants (SRS module M5). Written by people who contacted them through Nestnbest.
CREATE TABLE lister_reviews (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lister_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  author_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  rating     smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment    text NOT NULL,
  -- 'hidden' when the team took it off the site
  status     text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lister_id, author_id)   -- one review per person per lister; writing again replaces it
);
CREATE INDEX lister_reviews_lister_idx ON lister_reviews (lister_id, created_at DESC);
