-- Up Migration
-- City Wars phases (sourced): a round has a 12 h preparation phase, then a 36 h
-- attack phase. `attack_starts_at` marks the attack window start; scoring and
-- combat are only allowed in [attack_starts_at, ends_at). Existing rounds keep
-- attack_starts_at = starts_at so their already-running scoring window is
-- unchanged.
ALTER TABLE city_war_rounds ADD COLUMN attack_starts_at timestamptz;
UPDATE city_war_rounds SET attack_starts_at = starts_at WHERE attack_starts_at IS NULL;
ALTER TABLE city_war_rounds ALTER COLUMN attack_starts_at SET NOT NULL;
-- Down Migration
ALTER TABLE city_war_rounds DROP COLUMN attack_starts_at;
