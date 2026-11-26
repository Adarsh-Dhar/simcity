-- Up Migration
-- Design_Competitions (Req 27.1-27.8): one row per competition window, one
-- submission per Account, one vote per (voter, submission). `settled_at` marks
-- that rewards were granted; `rewarded_accounts` lists who received them.
CREATE TABLE design_competitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_at timestamptz NOT NULL UNIQUE,
  submission_ends_at timestamptz NOT NULL,
  voting_ends_at timestamptz NOT NULL,
  rewarded_accounts jsonb NOT NULL DEFAULT '[]'::jsonb,
  settled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_at < submission_ends_at AND submission_ends_at <= voting_ends_at)
);
CREATE INDEX design_competitions_due_idx ON design_competitions (voting_ends_at) WHERE settled_at IS NULL;

CREATE TABLE competition_submissions (
  competition_id uuid NOT NULL REFERENCES design_competitions (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  snapshot jsonb NOT NULL,
  submitted_at timestamptz NOT NULL,
  PRIMARY KEY (competition_id, account_id)
);

CREATE TABLE competition_votes (
  competition_id uuid NOT NULL,
  submission_account_id uuid NOT NULL,
  voter_account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (competition_id, submission_account_id, voter_account_id),
  FOREIGN KEY (competition_id, submission_account_id)
    REFERENCES competition_submissions (competition_id, account_id) ON DELETE CASCADE,
  CHECK (voter_account_id <> submission_account_id)
);

-- Seasons (Req 27.9-27.12): progress per (Season, Account). Rows of an ended
-- Season are never claimable; `forfeited_tiers` records what was forfeited.
CREATE TABLE season_progress (
  season integer NOT NULL CHECK (season >= 0),
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  progress integer NOT NULL DEFAULT 0 CHECK (progress >= 0),
  claimed_tiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  forfeited_tiers jsonb,
  forfeited_at timestamptz,
  PRIMARY KEY (season, account_id)
);
CREATE INDEX season_progress_unforfeited_idx ON season_progress (season) WHERE forfeited_at IS NULL;

-- Down Migration
DROP TABLE season_progress;
DROP TABLE competition_votes;
DROP TABLE competition_submissions;
DROP TABLE design_competitions;
