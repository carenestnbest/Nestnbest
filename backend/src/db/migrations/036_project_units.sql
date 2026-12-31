-- A project's unit types with their size and price, and how buyers pay (F5.2, F5.3).
-- units: a list like [{"name": "2 BHK", "area": 950, "price": 6500000}], in the order the builder wrote them.
ALTER TABLE projects ADD COLUMN units jsonb NOT NULL DEFAULT '[]';
ALTER TABLE projects ADD COLUMN payment_plan text;
