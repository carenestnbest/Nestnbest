-- Feature 1: accounts and login (SRS module M1)

CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name     text NOT NULL,
  middle_name    text,
  last_name      text NOT NULL,
  email          text NOT NULL,              -- always stored in lower case
  country_code   text,
  phone          text,
  password_hash  text NOT NULL,
  role           text NOT NULL DEFAULT 'buyer'
                 CHECK (role IN ('buyer', 'owner', 'builder', 'consultant', 'moderator', 'support', 'admin')),
  status         text NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active', 'suspended')),
  email_verified boolean NOT NULL DEFAULT false,
  phone_verified boolean NOT NULL DEFAULT false,
  avatar_url     text,
  last_login_at  timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email_key ON users (email);
CREATE UNIQUE INDEX users_phone_key ON users (country_code, phone) WHERE phone IS NOT NULL;

-- One-time codes sent by email, SMS or WhatsApp
CREATE TABLE otp_codes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target      text NOT NULL,                 -- email address or full phone number
  channel     text NOT NULL CHECK (channel IN ('email', 'sms', 'whatsapp')),
  purpose     text NOT NULL CHECK (purpose IN ('signup', 'login')),
  code_hash   text NOT NULL,
  attempts    integer NOT NULL DEFAULT 0,
  expires_at  timestamptz NOT NULL,
  verified_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX otp_codes_target_idx ON otp_codes (target, purpose, created_at DESC);

-- Password reset links
CREATE TABLE password_resets (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
