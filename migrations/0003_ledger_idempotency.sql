-- Up Migration
-- Append-only: the application never issues UPDATE or DELETE on this table.
CREATE TABLE ledger_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts (id),
  city_id uuid NOT NULL REFERENCES cities (id),
  resource text NOT NULL,
  delta bigint NOT NULL,
  balance bigint NOT NULL,
  reason text NOT NULL,
  server_time timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_entries_city_id_idx ON ledger_entries (city_id, id);
CREATE INDEX ledger_entries_account_id_idx ON ledger_entries (account_id, id);

CREATE TABLE idempotency_keys (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  key text NOT NULL,
  request_hash text NOT NULL,
  result jsonb NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, key)
);
CREATE INDEX idempotency_keys_applied_at_idx ON idempotency_keys (applied_at);

-- Down Migration
DROP TABLE idempotency_keys;
DROP TABLE ledger_entries;
