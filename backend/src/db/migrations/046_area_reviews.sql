-- What people say about living in a locality (for example "Sector 62, Noida"): a rating, what is
-- good and what is not. One review per person per locality; writing again replaces it.
CREATE TABLE area_reviews (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city       text NOT NULL,
  locality   text NOT NULL,
  author_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  rating     smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  -- How the person knows the place
  connection text NOT NULL CHECK (connection IN ('live', 'lived', 'work', 'visit')),
  good       text,
  bad        text,
  -- 'hidden' when the team took it off the site
  status     text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX area_reviews_one_each_idx ON area_reviews (author_id, lower(city), lower(locality));
CREATE INDEX area_reviews_place_idx ON area_reviews (lower(city), lower(locality), created_at DESC);
