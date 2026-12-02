-- Up Migration
-- Preset trading message attached to a Trade_Contract (no free text; open chat is out of scope).
ALTER TABLE trade_contracts ADD COLUMN message_code text
  CONSTRAINT trade_contracts_message_code_chk CHECK (message_code IS NULL OR message_code IN
    ('fair_deal', 'urgent', 'thanks', 'bulk_discount', 'long_term', 'first_time', 'restock', 'counter_offer'));
-- Down Migration
ALTER TABLE trade_contracts DROP COLUMN message_code;
