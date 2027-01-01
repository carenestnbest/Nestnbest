-- A project's brochure (one PDF), given only to signed-in visitors; each download is a lead for the builder (F5.8).
-- brochure_file is the file's name inside the private folder, never a public address.
ALTER TABLE projects ADD COLUMN brochure_file text;
ALTER TABLE projects ADD COLUMN brochure_name text;
ALTER TABLE leads ADD COLUMN brochure_at timestamptz;
