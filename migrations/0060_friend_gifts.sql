-- Up Migration
-- One row per (visitor, host, UTC day): the daily gift limit (Req 20.10, 20.11).
CREATE TABLE friend_gifts (
  visitor_account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  host_account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  gift_day date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (visitor_account_id, host_account_id, gift_day)
);
-- Down Migration
DROP TABLE friend_gifts;
