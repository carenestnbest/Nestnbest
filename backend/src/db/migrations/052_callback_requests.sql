-- F7.5: a buyer asks the lister to call them back, and says when it suits them
ALTER TABLE leads
  ADD COLUMN callback_at      timestamptz,   -- when the buyer last asked
  ADD COLUMN callback_time    text,          -- anytime | morning | afternoon | evening
  ADD COLUMN callback_done_at timestamptz;   -- when the lister marked the call as made
