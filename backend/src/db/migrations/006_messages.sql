-- Messages from the website's own forms: contact page, job applications and the newsletter box

CREATE TABLE contact_messages (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind       text NOT NULL DEFAULT 'contact' CHECK (kind IN ('contact', 'job')),
  subject    text NOT NULL,            -- the reason chosen on the contact page, or the job title
  name       text NOT NULL,
  email      text NOT NULL,
  phone      text,
  message    text NOT NULL,
  status     text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'handled')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX contact_messages_status_idx ON contact_messages (status, created_at DESC);

CREATE TABLE newsletter_subscribers (
  email      text PRIMARY KEY,         -- lower case
  created_at timestamptz NOT NULL DEFAULT now()
);
