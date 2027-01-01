-- A buyer can share their saved properties with family through a private link. The link holds
-- this random value; removing it ("Stop sharing") makes the old link stop working.
ALTER TABLE users ADD COLUMN shortlist_share_token text UNIQUE;
