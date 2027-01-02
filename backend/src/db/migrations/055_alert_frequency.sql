-- F9.6: how often a saved search emails its new matches
ALTER TABLE saved_searches
  ADD COLUMN frequency text NOT NULL DEFAULT 'daily' CHECK (frequency IN ('instant', 'daily', 'weekly'));
