-- The owner's decision of 2026-12-09: Business costs 99,90 KM, charged as 51,08 € (5108 cents).
-- Orders at the earlier 45,97 € stay valid, so past records keep their amount.
ALTER TABLE billing_order
  DROP CONSTRAINT billing_order_amount_minor_check,
  ADD CONSTRAINT billing_order_amount_minor_check
    CHECK (amount_minor IN (1529, 2551, 4597, 5108));
