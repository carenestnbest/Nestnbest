-- A message can carry one photo. The file is private: it is kept outside the public uploads and
-- is served only to the two people of the conversation. A message with a photo may have no words.
ALTER TABLE lead_messages ADD COLUMN photo text;
ALTER TABLE lead_messages ALTER COLUMN body DROP NOT NULL;
