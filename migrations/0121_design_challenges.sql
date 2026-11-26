-- Up Migration
-- Design_Challenges, objective progress, reward-track claims and Leagues
-- (buildit-parity-completion Req 14). Numbered 0121 because 0120 is the Port migration.
CREATE TABLE design_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  settled_at timestamptz,
  CONSTRAINT design_challenges_window_chk CHECK (ends_at > starts_at)
);
CREATE TABLE design_challenge_objectives (
  challenge_id uuid NOT NULL REFERENCES design_challenges (id) ON DELETE CASCADE,
  objective_id text NOT NULL,
  target integer NOT NULL CHECK (target > 0),
  design_currency_reward integer NOT NULL CHECK (design_currency_reward > 0),
  PRIMARY KEY (challenge_id, objective_id)
);
CREATE TABLE design_challenge_progress (
  challenge_id uuid NOT NULL REFERENCES design_challenges (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  objective_id text NOT NULL,
  progress integer NOT NULL DEFAULT 0 CHECK (progress >= 0),
  -- Lifetime counter value when the account first joined the challenge; progress is the delta.
  baseline integer NOT NULL DEFAULT 0 CHECK (baseline >= 0),
  completed_at timestamptz,
  PRIMARY KEY (challenge_id, account_id, objective_id)
);
-- Per-account Design_Currency balance and League standing.
CREATE TABLE design_challenge_accounts (
  account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  league text NOT NULL DEFAULT 'bronze'
    CHECK (league IN ('bronze', 'silver', 'gold', 'platinum', 'diamond', 'master')),
  design_currency integer NOT NULL DEFAULT 0 CHECK (design_currency >= 0)
);
CREATE TABLE design_challenge_track_claims (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  reward_id text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, reward_id)
);
CREATE INDEX design_challenge_progress_account_idx ON design_challenge_progress (account_id);
-- Down Migration
DROP TABLE design_challenge_track_claims;
DROP TABLE design_challenge_accounts;
DROP TABLE design_challenge_progress;
DROP TABLE design_challenge_objectives;
DROP TABLE design_challenges;
