-- Security hardening: signing out everywhere when a password changes

-- Logins made before this moment stop working. Set whenever the password is changed or reset.
ALTER TABLE users ADD COLUMN sessions_valid_from timestamptz;
