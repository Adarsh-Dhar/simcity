-- Up Migration
-- Port Cargo_Ships and Crates (buildit-parity-completion Req 13).
-- At most one non-departed ship per account is enforced by a partial unique index.
CREATE TABLE cargo_ships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  city_id uuid NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'loading' CHECK (status IN ('loading', 'departed')),
  arrived_at timestamptz NOT NULL DEFAULT now(),
  departs_at timestamptz NOT NULL,
  bonus_simoleons integer NOT NULL DEFAULT 0 CHECK (bonus_simoleons >= 0)
);
CREATE UNIQUE INDEX cargo_ships_account_active_idx ON cargo_ships (account_id) WHERE status = 'loading';
CREATE TABLE cargo_crates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ship_id uuid NOT NULL REFERENCES cargo_ships (id) ON DELETE CASCADE,
  item_id text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  reward_simoleons integer NOT NULL CHECK (reward_simoleons >= 0),
  loaded boolean NOT NULL DEFAULT false,
  loaded_at timestamptz
);
CREATE INDEX cargo_crates_ship_idx ON cargo_crates (ship_id);
-- Down Migration
DROP TABLE cargo_crates;
DROP TABLE cargo_ships;
