-- Up Migration
-- Club membership (Req 29.1-29.6): clubs are open by default; a closed club
-- admits only Players holding an invitation.
ALTER TABLE clubs ADD COLUMN is_open boolean NOT NULL DEFAULT true;

CREATE TABLE club_invitations (
  club_id uuid NOT NULL REFERENCES clubs (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  invited_by uuid REFERENCES accounts (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, account_id)
);
CREATE INDEX club_invitations_account_idx ON club_invitations (account_id);

-- Down Migration
DROP TABLE club_invitations;
ALTER TABLE clubs DROP COLUMN is_open;
