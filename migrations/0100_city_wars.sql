-- Up Migration
-- City_Wars (Req 30). A round pits two Clubs against each other. Club ids are
-- kept without a foreign key so history survives a Club being deleted.
CREATE TABLE city_war_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  settled_at timestamptz,
  -- Null when unsettled or when the round ended in a tie.
  winner_club_id uuid,
  is_tie boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT city_war_rounds_window_chk CHECK (ends_at > starts_at)
);
CREATE INDEX city_war_rounds_due_idx ON city_war_rounds (ends_at) WHERE settled_at IS NULL;

CREATE TABLE city_war_round_clubs (
  round_id uuid NOT NULL REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  club_id uuid NOT NULL,
  club_name text NOT NULL,
  -- Equals the sum of this Club's rows in city_war_scores; both are updated together.
  score integer NOT NULL DEFAULT 0,
  -- True until the round is settled; a Club is in at most one active round (30.1).
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (round_id, club_id),
  CONSTRAINT city_war_round_clubs_score_chk CHECK (score >= 0)
);
CREATE UNIQUE INDEX city_war_round_clubs_active_uq ON city_war_round_clubs (club_id) WHERE active;

CREATE TABLE city_war_scores (
  round_id uuid NOT NULL REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  club_id uuid NOT NULL,
  points integer NOT NULL DEFAULT 0,
  PRIMARY KEY (round_id, account_id),
  CONSTRAINT city_war_scores_points_chk CHECK (points >= 0)
);

-- At most one row per (round, member, reward type) (30.9).
CREATE TABLE city_war_rewards (
  round_id uuid NOT NULL REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  reward_type text NOT NULL,
  simoleons integer NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  -- Failed grant attempts so far.
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  granted_at timestamptz,
  PRIMARY KEY (round_id, account_id, reward_type),
  CONSTRAINT city_war_rewards_type_chk CHECK (reward_type IN ('participation', 'winner')),
  CONSTRAINT city_war_rewards_status_chk CHECK (status IN ('pending', 'granted', 'failed'))
);
CREATE INDEX city_war_rewards_due_idx ON city_war_rewards (next_attempt_at) WHERE status = 'pending';

-- One matchmaking run per window.
CREATE TABLE city_war_runs (
  window_start timestamptz PRIMARY KEY,
  ran_at timestamptz NOT NULL DEFAULT now()
);

-- Down Migration
DROP TABLE city_war_runs;
DROP TABLE city_war_rewards;
DROP TABLE city_war_scores;
DROP TABLE city_war_round_clubs;
DROP TABLE city_war_rounds;
