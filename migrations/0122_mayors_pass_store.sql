-- Up Migration
-- Mayor's Pass seasons, progress and claims, store ledger and Regional_Currency exchanges
-- (buildit-parity-completion Req 15 to 17). Numbered 0122 because 0121 is the Design_Challenges migration.
-- Every purchase is simulated: no payment provider, card data or payment tokens are stored.
CREATE TABLE mayors_pass_seasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  CONSTRAINT mayors_pass_seasons_window_chk CHECK (ends_at > starts_at)
);
CREATE TABLE mayors_pass_progress (
  season_id uuid NOT NULL REFERENCES mayors_pass_seasons (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  points integer NOT NULL DEFAULT 0 CHECK (points >= 0),
  premium_unlocked boolean NOT NULL DEFAULT false,
  premium_plus_unlocked boolean NOT NULL DEFAULT false,
  PRIMARY KEY (season_id, account_id)
);
-- The primary key makes a tier claim happen at most once per season, account and track.
CREATE TABLE mayors_pass_claims (
  season_id uuid NOT NULL REFERENCES mayors_pass_seasons (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  track text NOT NULL CHECK (track IN ('free', 'premium', 'premium_plus')),
  tier integer NOT NULL CHECK (tier > 0),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (season_id, account_id, track, tier)
);
-- One row per balance change of a purchase, so the rows of a purchase sum to its balance delta.
CREATE TABLE store_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  item_id text NOT NULL,
  price_currency text NOT NULL,
  price_amount integer NOT NULL CHECK (price_amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX store_ledger_account_idx ON store_ledger (account_id, created_at);
CREATE TABLE regional_currency_exchanges (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  theme_id text NOT NULL,
  amount_exchanged integer NOT NULL CHECK (amount_exchanged > 0),
  simoleons_granted integer NOT NULL CHECK (simoleons_granted >= 0),
  exchanged_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX regional_currency_exchanges_daily_idx ON regional_currency_exchanges (account_id, theme_id, exchanged_on);

-- Down Migration
DROP TABLE IF EXISTS regional_currency_exchanges;
DROP TABLE IF EXISTS store_ledger;
DROP TABLE IF EXISTS mayors_pass_claims;
DROP TABLE IF EXISTS mayors_pass_progress;
DROP TABLE IF EXISTS mayors_pass_seasons;
