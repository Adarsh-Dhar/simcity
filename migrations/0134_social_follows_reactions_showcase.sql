-- Up Migration
-- Following mayors, reactions to cities and the city showcase.
CREATE TABLE follows (
  follower_account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  followee_account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_account_id, followee_account_id),
  CONSTRAINT follows_not_self_chk CHECK (follower_account_id <> followee_account_id)
);
CREATE INDEX follows_followee_idx ON follows (followee_account_id);

CREATE TABLE city_reactions (
  city_id uuid NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  kind text NOT NULL CONSTRAINT city_reactions_kind_chk CHECK (kind IN ('like', 'wow', 'love')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (city_id, account_id)
);
CREATE INDEX city_reactions_city_idx ON city_reactions (city_id);

CREATE TABLE city_showcases (
  account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  caption text NOT NULL DEFAULT '' CONSTRAINT city_showcases_caption_chk CHECK (char_length(caption) <= 80),
  published_at timestamptz NOT NULL DEFAULT now()
);
-- Down Migration
DROP TABLE city_showcases;
DROP TABLE city_reactions;
DROP TABLE follows;
