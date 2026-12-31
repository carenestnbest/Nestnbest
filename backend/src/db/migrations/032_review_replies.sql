-- The builder or consultant can answer a review once; the answer shows under the review (F11.3).
ALTER TABLE lister_reviews ADD COLUMN reply text;
ALTER TABLE lister_reviews ADD COLUMN replied_at timestamptz;
