-- Up Migration
-- Monster_Trouble state and victory reward type (buildit-parity-completion Req 9).
-- status: alive while the round runs; defeated when health reaches 0 before the
-- round ends; undefeated once the round closes with health above 0.
ALTER TABLE city_war_monster
  ADD COLUMN status text NOT NULL DEFAULT 'alive',
  ADD COLUMN defeated_at timestamptz,
  ADD CONSTRAINT city_war_monster_status_chk CHECK (status IN ('alive', 'defeated', 'undefeated'));
ALTER TABLE city_war_rewards DROP CONSTRAINT city_war_rewards_type_chk;
ALTER TABLE city_war_rewards
  ADD CONSTRAINT city_war_rewards_type_chk CHECK (reward_type IN ('participation', 'winner', 'monster'));
-- Down Migration
DELETE FROM city_war_rewards WHERE reward_type = 'monster';
ALTER TABLE city_war_rewards DROP CONSTRAINT city_war_rewards_type_chk;
ALTER TABLE city_war_rewards
  ADD CONSTRAINT city_war_rewards_type_chk CHECK (reward_type IN ('participation', 'winner'));
ALTER TABLE city_war_monster
  DROP CONSTRAINT city_war_monster_status_chk,
  DROP COLUMN defeated_at,
  DROP COLUMN status;
