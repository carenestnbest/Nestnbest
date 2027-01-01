-- What people search for on the search page (F17.3). One row per search, with how many listings
-- it found. Nothing about the person is kept: no account, no address of their computer.
CREATE TABLE search_log (
  id         bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  type       text,
  city       text,
  locality   text,
  bedrooms   text,
  words      text,
  results    integer NOT NULL
);
CREATE INDEX search_log_time_idx ON search_log (created_at);
