-- F7.8: the lister sets a day to follow a lead up, and is reminded by email that morning
ALTER TABLE leads
  ADD COLUMN follow_up_on           date,   -- the day chosen; NULL = no reminder
  ADD COLUMN follow_up_reminded_for date;   -- the day already reminded about, so it is sent once
CREATE INDEX leads_follow_up_idx ON leads (follow_up_on) WHERE follow_up_on IS NOT NULL;
