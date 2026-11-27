-- Up Migration
-- VIP Club: VIP points earned from City Cash spend and one-time milestone claims
-- (buildit-parity-gap-closure Req 14.5 to 14.7). Numbered 0124 after 0123_contest.
CREATE TABLE vip_points (
  account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  points bigint NOT NULL DEFAULT 0 CHECK (points >= 0)
);
-- The primary key makes a claim happen at most once per account and milestone (Req 14.7).
CREATE TABLE vip_claims (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  milestone_id text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, milestone_id)
);
-- Down Migration
DROP TABLE IF EXISTS vip_claims;
DROP TABLE IF EXISTS vip_points;
