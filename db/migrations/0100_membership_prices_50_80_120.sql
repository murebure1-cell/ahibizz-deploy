-- The owner's decision of 2026-12-14: Basic 50 KM, Startup 80 KM, Business 120 KM a month,
-- charged as 25,56 €, 40,90 € and 61,36 € (2556, 4090, 6136 cents).
-- Orders at earlier prices stay valid, so past records keep their amount.
ALTER TABLE billing_order
  DROP CONSTRAINT billing_order_amount_minor_check,
  ADD CONSTRAINT billing_order_amount_minor_check
    CHECK (amount_minor IN (1529, 2551, 4597, 5108, 2556, 4090, 6136));
