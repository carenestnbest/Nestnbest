-- Blog articles written by the team in the admin panel (SRS module M10).
CREATE TABLE blog_posts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            text NOT NULL UNIQUE,          -- the address: /blog/<slug>
  title           text NOT NULL,
  excerpt         text NOT NULL,                 -- the short summary under the title
  category        text NOT NULL,
  author_name     text NOT NULL,
  -- Plain text. A line starting with "## " is a heading, "- " is a bullet point,
  -- and an empty line starts a new paragraph.
  body            text NOT NULL,
  cover_url       text,
  cover_thumb_url text,
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  featured        boolean NOT NULL DEFAULT false,
  published_at    timestamptz,
  created_by      uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX blog_posts_published_idx ON blog_posts (published_at DESC) WHERE status = 'published';
