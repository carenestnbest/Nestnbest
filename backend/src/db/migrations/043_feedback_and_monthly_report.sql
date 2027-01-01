-- Feedback from the "Feedback" button (F18.5) is kept with the other website messages.
ALTER TABLE contact_messages DROP CONSTRAINT contact_messages_kind_check;
ALTER TABLE contact_messages ADD CONSTRAINT contact_messages_kind_check CHECK (kind IN ('contact', 'job', 'feedback'));
-- 1 (bad) to 5 (very good); only feedback has it
ALTER TABLE contact_messages ADD COLUMN rating smallint CHECK (rating BETWEEN 1 AND 5);
-- The page the person was on when they wrote, e.g. /filter?type=rent
ALTER TABLE contact_messages ADD COLUMN page text;

-- The month (its first day) of the last monthly report emailed to a lister (F17.4)
ALTER TABLE users ADD COLUMN monthly_report_for date;
