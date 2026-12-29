-- Verifying an email or phone after sign-up, and reminder emails

-- One-time codes can now also be asked for by a signed-in user to verify their own email or phone
ALTER TABLE otp_codes DROP CONSTRAINT otp_codes_purpose_check;
ALTER TABLE otp_codes ADD CONSTRAINT otp_codes_purpose_check CHECK (purpose IN ('signup', 'login', 'verify'));

-- The publish date a "your listing expires soon" email was sent for. A renewed or re-approved
-- listing has a new publish date, so it is reminded again next time.
ALTER TABLE properties ADD COLUMN expiry_reminder_for timestamptz;

-- When the "your visit is tomorrow" email went out; cleared if the visit moves to another time
ALTER TABLE visits ADD COLUMN reminded_at timestamptz;
