-- Business profile of builders and consultants, shown on their public profile page.
ALTER TABLE users
  ADD COLUMN company_name text,
  ADD COLUMN about        text,
  ADD COLUMN rera_number  text,   -- the person's own RERA agent or promoter registration number, as they typed it
  ADD COLUMN logo_url     text;
