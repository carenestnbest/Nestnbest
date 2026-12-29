-- PIN code lookup for the post-property form: fills city, district and state from the PIN code.
-- PIN codes of the launch area are stored here; others are looked up from India Post once and then kept.
CREATE TABLE pincodes (
  pincode    text PRIMARY KEY CHECK (pincode ~ '^[1-9][0-9]{5}$'),
  city       text NOT NULL DEFAULT '',
  district   text NOT NULL DEFAULT '',
  state      text NOT NULL DEFAULT '',
  localities text[] NOT NULL DEFAULT '{}',     -- post office names, offered as locality suggestions
  source     text NOT NULL DEFAULT 'india_post',
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO pincodes (pincode, city, district, state, source) VALUES
  ('201301', 'Noida', 'Gautam Buddha Nagar', 'Uttar Pradesh', 'seed'),
  ('201303', 'Noida', 'Gautam Buddha Nagar', 'Uttar Pradesh', 'seed'),
  ('201304', 'Noida', 'Gautam Buddha Nagar', 'Uttar Pradesh', 'seed'),
  ('201305', 'Noida', 'Gautam Buddha Nagar', 'Uttar Pradesh', 'seed'),
  ('201307', 'Noida', 'Gautam Buddha Nagar', 'Uttar Pradesh', 'seed'),
  ('201309', 'Noida', 'Gautam Buddha Nagar', 'Uttar Pradesh', 'seed'),
  ('201306', 'Greater Noida', 'Gautam Buddha Nagar', 'Uttar Pradesh', 'seed'),
  ('201308', 'Greater Noida', 'Gautam Buddha Nagar', 'Uttar Pradesh', 'seed'),
  ('201310', 'Greater Noida', 'Gautam Buddha Nagar', 'Uttar Pradesh', 'seed'),
  ('201318', 'Greater Noida', 'Gautam Buddha Nagar', 'Uttar Pradesh', 'seed');
