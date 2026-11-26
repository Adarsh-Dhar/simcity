-- Up Migration
-- One Satellite_City per Account (Req 26.1, 26.3) with its own grid, Inventory
-- and settlement time (Req 26.4, 26.9), all inside `state` and `last_settled_at`.
CREATE TABLE satellite_cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL UNIQUE REFERENCES accounts (id) ON DELETE CASCADE,
  theme text NOT NULL,
  schema_version integer NOT NULL CHECK (schema_version >= 0),
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  state jsonb NOT NULL,
  last_settled_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Ledger entries of a Satellite_City carry its id in city_id.
ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_city_id_fkey;
-- Down Migration
DELETE FROM ledger_entries WHERE city_id NOT IN (SELECT id FROM cities);
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_city_id_fkey FOREIGN KEY (city_id) REFERENCES cities (id);
DROP TABLE satellite_cities;
