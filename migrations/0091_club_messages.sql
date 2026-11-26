-- Up Migration
-- Club_Chat messages (Req 29.7-29.10, 29.16, 29.17). `id` is a monotonically
-- increasing cursor that clients poll with (`since`).
CREATE TABLE club_messages (
  id bigserial PRIMARY KEY,
  club_id uuid NOT NULL REFERENCES clubs (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) >= 1),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX club_messages_club_idx ON club_messages (club_id, id);

-- Down Migration
DROP TABLE club_messages;
