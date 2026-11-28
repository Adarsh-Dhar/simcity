-- Up Migration
-- Cargo_Ship Golden Key bonus: a fully loaded ship pays PORT.goldenKeyBonus Golden Keys on departure.
ALTER TABLE cargo_ships ADD COLUMN bonus_golden_keys integer NOT NULL DEFAULT 0 CHECK (bonus_golden_keys >= 0);
-- Down Migration
ALTER TABLE cargo_ships DROP COLUMN bonus_golden_keys;
