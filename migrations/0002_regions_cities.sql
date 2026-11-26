-- Up Migration
CREATE TABLE regions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_count integer NOT NULL DEFAULT 0 CHECK (city_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL UNIQUE REFERENCES accounts (id) ON DELETE CASCADE,
  region_id uuid REFERENCES regions (id),
  schema_version integer NOT NULL CHECK (schema_version >= 0),
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  state jsonb NOT NULL,
  last_settled_at timestamptz NOT NULL DEFAULT now(),
  region_changed_at timestamptz
);
CREATE INDEX cities_region_id_idx ON cities (region_id);

-- Down Migration
DROP TABLE cities;
DROP TABLE regions;
