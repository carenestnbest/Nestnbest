-- Notification settings (SRS module M11): what a person has switched off.
-- Each entry is "<kind>.email" or "<kind>.bell", for example "searches.email". Empty means everything is on.
ALTER TABLE users ADD COLUMN notifications_off text[] NOT NULL DEFAULT '{}';
