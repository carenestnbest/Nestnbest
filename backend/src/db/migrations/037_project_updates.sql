-- Construction updates on a project: a dated note from the builder with how far the work is and
-- an optional photo (F5.6). Shown on the project page, newest first.
CREATE TABLE project_updates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  note       text NOT NULL,
  progress   smallint CHECK (progress BETWEEN 0 AND 100),   -- percent complete; empty when not given
  image_url  text,
  thumb_url  text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_updates_project_idx ON project_updates (project_id, created_at DESC);
