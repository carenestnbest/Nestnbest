-- One short message the team can show at the top of every public page (for example an offer, a new
-- city, or planned maintenance). There is only ever one row.
CREATE TABLE site_announcement (
  id         boolean PRIMARY KEY DEFAULT true CHECK (id),
  message    text NOT NULL DEFAULT '',
  -- Optional button: an address on this site ("/projects") or a full https address
  link_url   text,
  link_label text,
  tone       text NOT NULL DEFAULT 'info' CHECK (tone IN ('info', 'good', 'warning')),
  active     boolean NOT NULL DEFAULT false,
  -- Stops showing by itself after this moment; empty means "until switched off"
  ends_at    timestamptz,
  -- Goes up when the message changes, so people who closed the old one see the new one
  version    integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users (id) ON DELETE SET NULL
);
INSERT INTO site_announcement DEFAULT VALUES;
