-- Up Migration
CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  username_lower text GENERATED ALWAYS AS (lower(username)) STORED,
  email text NOT NULL,
  email_lower text GENERATED ALWAYS AS (lower(email)) STORED,
  password_hash text NOT NULL,
  password_algo text NOT NULL DEFAULT 'argon2id',
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Case-insensitive uniqueness (Req 8.2)
CREATE UNIQUE INDEX accounts_username_lower_uq ON accounts (username_lower);
CREATE UNIQUE INDEX accounts_email_lower_uq ON accounts (email_lower);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_account_id_idx ON sessions (account_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

-- Down Migration
DROP TABLE sessions;
DROP TABLE accounts;
