-- After a visit the buyer says whether the property matched its photos and details (F8.7, S6).
ALTER TABLE visits ADD COLUMN feedback_match text CHECK (feedback_match IN ('yes', 'partly', 'no'));
ALTER TABLE visits ADD COLUMN feedback_note text;
ALTER TABLE visits ADD COLUMN feedback_at timestamptz;
