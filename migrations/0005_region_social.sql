-- Up Migration
CREATE TABLE region_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id uuid NOT NULL REFERENCES regions (id) ON DELETE CASCADE,
  required jsonb NOT NULL,
  contributed jsonb NOT NULL DEFAULT '{}'::jsonb,
  contributors jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active'
    CONSTRAINT region_projects_status_chk CHECK (status IN ('active', 'completed', 'expired')),
  deadline timestamptz NOT NULL
);
CREATE INDEX region_projects_region_idx ON region_projects (region_id, status);

CREATE TABLE region_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id uuid NOT NULL REFERENCES regions (id) ON DELETE CASCADE,
  template_id text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  rewarded_accounts jsonb NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT region_events_window_chk CHECK (ends_at > starts_at)
);
CREATE INDEX region_events_region_idx ON region_events (region_id, ends_at);

CREATE TABLE friends (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  friend_account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CONSTRAINT friends_status_chk CHECK (status IN ('pending', 'accepted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, friend_account_id),
  CONSTRAINT friends_not_self_chk CHECK (account_id <> friend_account_id)
);
CREATE INDEX friends_friend_idx ON friends (friend_account_id, status);

CREATE TABLE clubs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  owner_account_id uuid NOT NULL REFERENCES accounts (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX clubs_name_lower_uq ON clubs (lower(name));

CREATE TABLE club_members (
  club_id uuid NOT NULL REFERENCES clubs (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member'
    CONSTRAINT club_members_role_chk CHECK (role IN ('owner', 'officer', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, account_id),
  -- An account belongs to at most one club.
  CONSTRAINT club_members_account_uq UNIQUE (account_id)
);

-- Down Migration
DROP TABLE club_members;
DROP TABLE clubs;
DROP TABLE friends;
DROP TABLE region_events;
DROP TABLE region_projects;
