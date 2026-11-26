-- Up Migration
-- Order create/cancel operations, counted in a rolling 10-minute window (Req 18.6).
CREATE TABLE market_operations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('create', 'cancel')),
  created_at timestamptz NOT NULL
);
CREATE INDEX market_operations_account_idx ON market_operations (account_id, created_at);

-- 10-minute rate-limit period per Account (Req 18.6, 18.7).
CREATE TABLE market_rate_limits (
  account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  limited_until timestamptz NOT NULL
);

-- Down Migration
DROP TABLE market_rate_limits;
DROP TABLE market_operations;
