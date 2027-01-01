-- People who work with a builder or consultant. They have no login of their own: the lister
-- keeps their name and phone here and gives each lead to one of them to follow up.
CREATE TABLE team_members (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name       text NOT NULL,
  phone      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX team_members_owner_idx ON team_members (owner_id, created_at);

-- Who the lister gave the lead to; empty when nobody, or when that person was removed
ALTER TABLE leads ADD COLUMN assigned_to uuid REFERENCES team_members (id) ON DELETE SET NULL;
CREATE INDEX leads_assigned_idx ON leads (assigned_to) WHERE assigned_to IS NOT NULL;
