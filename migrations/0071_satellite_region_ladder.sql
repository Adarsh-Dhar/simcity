-- Up Migration
-- One Satellite_City per Themed_Region per Account (Req 10.2). Existing rows
-- (one per Account) stay valid (Req 10.13).
ALTER TABLE satellite_cities DROP CONSTRAINT satellite_cities_account_id_key;
ALTER TABLE satellite_cities ADD CONSTRAINT satellite_cities_account_theme_key UNIQUE (account_id, theme);
-- Down Migration
-- Keeps the oldest Satellite_City per Account so the single-satellite constraint can return.
DELETE FROM satellite_cities s USING satellite_cities o
 WHERE s.account_id = o.account_id AND (o.created_at, o.id) < (s.created_at, s.id);
ALTER TABLE satellite_cities DROP CONSTRAINT satellite_cities_account_theme_key;
ALTER TABLE satellite_cities ADD CONSTRAINT satellite_cities_account_id_key UNIQUE (account_id);
