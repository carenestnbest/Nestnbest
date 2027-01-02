-- F8.2: the days and hours when a listing can be visited.
-- NULL = any day, 8 am to 8 pm. Otherwise { "days": ["mon", ...], "from": "10:00", "to": "18:00" }.
ALTER TABLE properties ADD COLUMN visit_hours jsonb;
