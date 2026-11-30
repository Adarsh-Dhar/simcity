-- Up Migration
-- Trade history looks up executions by buyer or seller and contracts by
-- proposer or recipient, then sorts by time. The existing indexes only cover
-- order ids, region/item stats, and (account, status), so account history had
-- to scan and sort the whole table.
CREATE INDEX trade_executions_buyer_history_idx
  ON trade_executions (buyer_account_id, executed_at DESC, id DESC);
CREATE INDEX trade_executions_seller_history_idx
  ON trade_executions (seller_account_id, executed_at DESC, id DESC);
CREATE INDEX trade_contracts_proposer_history_idx
  ON trade_contracts (proposer_account_id, created_at DESC, id DESC);
CREATE INDEX trade_contracts_recipient_history_idx
  ON trade_contracts (recipient_account_id, created_at DESC, id DESC);

-- Down Migration
DROP INDEX trade_contracts_recipient_history_idx;
DROP INDEX trade_contracts_proposer_history_idx;
DROP INDEX trade_executions_seller_history_idx;
DROP INDEX trade_executions_buyer_history_idx;
