-- Photos are now saved in two sizes: a large one for the listing page and a small one for cards.
-- Older photos have no small copy until "npm run reprocess-photos" is run.
ALTER TABLE property_images ADD COLUMN thumb_url text;
