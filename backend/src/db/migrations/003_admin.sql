-- Feature 3: admin panel (SRS module M16)

-- Who did what in the admin panel (audit log, F16.10)
CREATE TABLE admin_actions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id    uuid REFERENCES users (id) ON DELETE SET NULL,
  action      text NOT NULL,          -- property.approve, property.reject, user.suspend, user.activate
  target_type text NOT NULL,          -- property or user
  target_id   uuid NOT NULL,
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX admin_actions_created_idx ON admin_actions (created_at DESC);
CREATE INDEX admin_actions_target_idx ON admin_actions (target_type, target_id);

-- Who approved or rejected a listing, and when
ALTER TABLE properties ADD COLUMN reviewed_by uuid REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE properties ADD COLUMN reviewed_at timestamptz;
