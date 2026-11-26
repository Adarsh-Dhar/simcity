-- Up Migration
-- City_Wars combat (buildit-parity-completion Req 7, 8, 9).
CREATE TABLE city_war_attack_cooldowns (
  round_id uuid NOT NULL REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  action_id text NOT NULL,
  available_at timestamptz NOT NULL,
  PRIMARY KEY (round_id, account_id, action_id)
);
CREATE TABLE city_war_damage (
  round_id uuid NOT NULL REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  city_id uuid NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
  building_id text NOT NULL,
  damage integer NOT NULL CHECK (damage >= 0),
  applied_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (round_id, city_id, building_id)
);
-- Disaster card effects and active defence actions (card_id holds the defence action id).
CREATE TABLE city_war_disaster_effects (
  round_id uuid NOT NULL REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  city_id uuid NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
  card_id text NOT NULL,
  started_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  PRIMARY KEY (round_id, city_id, card_id, started_at)
);
CREATE TABLE city_war_monster (
  round_id uuid PRIMARY KEY REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  max_health integer NOT NULL CHECK (max_health > 0),
  health integer NOT NULL CHECK (health >= 0),
  last_attack_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE city_war_monster_contributions (
  round_id uuid NOT NULL REFERENCES city_war_rounds (id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  damage_dealt integer NOT NULL DEFAULT 0 CHECK (damage_dealt >= 0),
  PRIMARY KEY (round_id, account_id)
);
-- Down Migration
DROP TABLE city_war_monster_contributions;
DROP TABLE city_war_monster;
DROP TABLE city_war_disaster_effects;
DROP TABLE city_war_damage;
DROP TABLE city_war_attack_cooldowns;
