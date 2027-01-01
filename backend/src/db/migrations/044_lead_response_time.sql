-- When the lister first dealt with a lead: the moment it left "New" (marked contacted, a visit
-- confirmed, closed or lost). Used to tell listers, and buyers, how fast a lister answers.
-- Leads answered before this update have no time, so they are not counted.
ALTER TABLE leads ADD COLUMN first_response_at timestamptz;
