-- Enquiries on a builder project (not on one of its units) are leads too.
-- For these, property_id is empty, project_id is set, and property_title holds the project name.
ALTER TABLE leads ADD COLUMN project_id uuid REFERENCES projects (id) ON DELETE SET NULL;
CREATE UNIQUE INDEX leads_project_buyer_key ON leads (project_id, buyer_id) WHERE project_id IS NOT NULL;
