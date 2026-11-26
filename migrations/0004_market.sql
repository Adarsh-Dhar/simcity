-- Up Migration
CREATE TABLE market_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts (id),
  city_id uuid NOT NULL REFERENCES cities (id),
  region_id uuid NOT NULL REFERENCES regions (id),
  item_id text NOT NULL,
  side text NOT NULL CHECK (side IN ('buy', 'sell')),
  quantity integer NOT NULL CHECK (quantity > 0),
  filled_quantity integer NOT NULL DEFAULT 0,
  unit_price numeric NOT NULL CHECK (unit_price > 0),
  status text NOT NULL DEFAULT 'open'
    CONSTRAINT market_orders_status_chk CHECK (status IN ('open', 'filled', 'cancelled', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CONSTRAINT market_orders_filled_chk CHECK (filled_quantity >= 0 AND filled_quantity <= quantity)
);
CREATE INDEX market_orders_book_idx ON market_orders (region_id, item_id, side, unit_price, created_at, id)
  WHERE status = 'open';
CREATE INDEX market_orders_account_idx ON market_orders (account_id, status);

CREATE TABLE trade_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buy_order_id uuid NOT NULL REFERENCES market_orders (id),
  sell_order_id uuid NOT NULL REFERENCES market_orders (id),
  buyer_account_id uuid NOT NULL REFERENCES accounts (id),
  seller_account_id uuid NOT NULL REFERENCES accounts (id),
  region_id uuid NOT NULL REFERENCES regions (id),
  item_id text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric NOT NULL CHECK (unit_price > 0),
  fee numeric NOT NULL DEFAULT 0 CHECK (fee >= 0),
  executed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trade_executions_buy_idx ON trade_executions (buy_order_id);
CREATE INDEX trade_executions_sell_idx ON trade_executions (sell_order_id);
CREATE INDEX trade_executions_region_item_idx ON trade_executions (region_id, item_id, executed_at);

CREATE TABLE trade_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposer_account_id uuid NOT NULL REFERENCES accounts (id),
  recipient_account_id uuid NOT NULL REFERENCES accounts (id),
  offered jsonb NOT NULL,
  requested jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CONSTRAINT trade_contracts_status_chk CHECK (status IN ('pending', 'completed', 'cancelled', 'declined', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX trade_contracts_proposer_idx ON trade_contracts (proposer_account_id, status);
CREATE INDEX trade_contracts_recipient_idx ON trade_contracts (recipient_account_id, status);

-- Down Migration
DROP TABLE trade_contracts;
DROP TABLE trade_executions;
DROP TABLE market_orders;
