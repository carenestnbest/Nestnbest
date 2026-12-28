-- Admin tools (SRS module M16): report handling, and cities and localities kept in the database

ALTER TABLE property_reports
  ADD COLUMN resolved_at timestamptz,
  ADD COLUMN resolved_by uuid REFERENCES users (id) ON DELETE SET NULL,
  ADD COLUMN resolution  text CHECK (resolution IN ('dismissed', 'taken_down'));

-- Cities offered in menus and forms. "launch" cities are the ones the site serves first.
CREATE TABLE cities (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  state      text NOT NULL DEFAULT '',
  launch     boolean NOT NULL DEFAULT false,
  active     boolean NOT NULL DEFAULT true,
  sort_order serial,                          -- the order cities were added in
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX cities_name_key ON cities (lower(name));

-- Localities suggested while typing; people can still type any other locality
CREATE TABLE localities (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id    uuid NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX localities_city_name_key ON localities (city_id, lower(name));

INSERT INTO cities (name, state, launch) VALUES
  ('Noida', 'Delhi NCR', true),
  ('Greater Noida', 'Delhi NCR', true),
  ('Ghaziabad', 'Delhi NCR', false),
  ('Delhi', 'Delhi NCR', false),
  ('Gurgaon', 'Delhi NCR', false),
  ('Faridabad', 'Delhi NCR', false);

INSERT INTO localities (city_id, name)
SELECT c.id, l.name FROM cities c
JOIN (VALUES
  ('Noida', 'Sector 18'), ('Noida', 'Sector 50'), ('Noida', 'Sector 62'), ('Noida', 'Sector 74'),
  ('Noida', 'Sector 75'), ('Noida', 'Sector 76'), ('Noida', 'Sector 78'), ('Noida', 'Sector 93'),
  ('Noida', 'Sector 100'), ('Noida', 'Sector 104'), ('Noida', 'Sector 107'), ('Noida', 'Sector 121'),
  ('Noida', 'Sector 128'), ('Noida', 'Sector 137'), ('Noida', 'Sector 143'), ('Noida', 'Sector 150'),
  ('Greater Noida', 'Noida Extension'), ('Greater Noida', 'Techzone 4'), ('Greater Noida', 'Pari Chowk'),
  ('Greater Noida', 'Knowledge Park'), ('Greater Noida', 'Alpha 1'), ('Greater Noida', 'Alpha 2'),
  ('Greater Noida', 'Beta 1'), ('Greater Noida', 'Beta 2'), ('Greater Noida', 'Gamma 1'),
  ('Greater Noida', 'Delta 1'), ('Greater Noida', 'Omicron'), ('Greater Noida', 'Zeta 1'),
  ('Greater Noida', 'Chi Phi'), ('Greater Noida', 'Yamuna Expressway')
) AS l (city, name) ON l.city = c.name;
