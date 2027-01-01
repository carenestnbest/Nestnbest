-- Ownership papers for a listing and the "Verified" badge the team gives after checking them (F12.3, F12.4).
-- The papers are private: only the lister and the team can open them. file_name is a name inside the private folder.
CREATE TABLE property_documents (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  kind        text NOT NULL,          -- what the lister said it is, e.g. "Sale deed"
  file_name   text NOT NULL,
  shown_name  text NOT NULL,          -- the name used when someone downloads it
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX property_documents_property_idx ON property_documents (property_id, created_at);

ALTER TABLE properties ADD COLUMN verified_at timestamptz;
ALTER TABLE properties ADD COLUMN verified_by uuid REFERENCES users (id) ON DELETE SET NULL;
