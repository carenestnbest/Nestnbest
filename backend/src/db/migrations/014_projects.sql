-- Builder projects (SRS module M10): a page for a housing or commercial project that groups its listings

CREATE TABLE projects (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name             text NOT NULL,
  builder_name     text NOT NULL,
  description      text,
  city             text NOT NULL,
  locality         text,
  address          text,
  pincode          text,
  stage            text NOT NULL DEFAULT 'Under Construction'
                   CHECK (stage IN ('New Launch', 'Under Construction', 'Ready to Move')),
  possession       text,                       -- e.g. "December 2027"
  rera_id          text,
  total_towers     integer,
  total_units      integer,
  land_area        text,                       -- e.g. "5 acres"
  unit_types       text,                       -- e.g. "2, 3 and 4 BHK"
  price_min        numeric(14, 0),             -- rupees
  price_max        numeric(14, 0),
  amenities        text[] NOT NULL DEFAULT '{}',
  status           text NOT NULL DEFAULT 'in_review' CHECK (status IN ('in_review', 'live', 'rejected')),
  rejection_reason text,
  published_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX projects_owner_idx ON projects (owner_id);
CREATE INDEX projects_live_idx ON projects (published_at DESC) WHERE status = 'live';

CREATE TABLE project_images (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  url        text NOT NULL,
  thumb_url  text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_images_project_idx ON project_images (project_id, sort_order);

-- A listing can belong to one project
ALTER TABLE properties ADD COLUMN project_id uuid REFERENCES projects (id) ON DELETE SET NULL;
CREATE INDEX properties_project_idx ON properties (project_id) WHERE project_id IS NOT NULL;
