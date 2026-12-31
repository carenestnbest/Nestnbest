-- A YouTube link to a video tour of the listing (F3.1, F4.5). Floor plans are photos with the
-- category 'floorPlan' in property_images, so they need no new column.
ALTER TABLE properties ADD COLUMN video_url text;
