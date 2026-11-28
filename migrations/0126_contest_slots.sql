-- Up Migration
-- Contest of Mayors weekly slot picks and reroll counts (buildit-parity-audit-remediation Req 8.1, 8.2, 19.1).
-- Numbered 0126 after 0125_pass_weekly_cap. One row per account, Contest_Week and slot; a new week starts with
-- no rows, which resets picks and rerolls.
CREATE TABLE contest_slots (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  week_index integer NOT NULL,
  slot_index integer NOT NULL,
  state jsonb NOT NULL,
  rerolls_used integer NOT NULL DEFAULT 0 CHECK (rerolls_used >= 0),
  PRIMARY KEY (account_id, week_index, slot_index)
);
-- Down Migration
DROP TABLE IF EXISTS contest_slots;
