-- Ahi krediti (the owner's decision of 2026-12-07): packs bought by card through Dodo as one-time
-- payments, later spent on "Sponzorisano". 1 KM = 10 credits; credits do not expire and cannot be
-- transferred or paid out, and they never grant an identity or Halal badge. Nothing here charges
-- anybody: with AHIBIZZ_BILLING off, or without the three credit products, the tables stay empty.
-- The archived wallet tables (0032-0034, 0052, 0053) and promotion_* are not used and not touched.

-- One purchase of one pack. The three packs of src/lib/credits.ts are the only rows possible.
CREATE TABLE credit_order (
    id uuid PRIMARY KEY,
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    request_id uuid NOT NULL,
    mode text NOT NULL CHECK (mode IN ('test','live')),
    pack text NOT NULL,
    credits integer NOT NULL,
    -- Euro cents.
    amount_minor integer NOT NULL,
    status text NOT NULL CHECK (status IN
        ('created','open','paid','failed','abandoned','refunded','held')),
    hold_reason text CHECK (hold_reason IS NULL OR char_length(hold_reason) BETWEEN 1 AND 60),
    dodo_session_id text CHECK (dodo_session_id IS NULL OR dodo_session_id ~ '^cks_[A-Za-z0-9_-]{1,100}$'),
    checkout_url text CHECK (checkout_url IS NULL OR char_length(checkout_url) <= 500),
    dodo_payment_id text CHECK (dodo_payment_id IS NULL OR dodo_payment_id ~ '^[A-Za-z0-9_-]{1,128}$'),
    last_verified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, request_id),
    CHECK ((pack = 'small' AND credits = 200 AND amount_minor = 1023)
        OR (pack = 'medium' AND credits = 550 AND amount_minor = 2556)
        OR (pack = 'large' AND credits = 1150 AND amount_minor = 5113)),
    CHECK (status <> 'open' OR dodo_session_id IS NOT NULL),
    -- Paid only with the Dodo payment that paid it, and that payment stays with the order.
    CHECK ((status IN ('paid','refunded')) = (dodo_payment_id IS NOT NULL)),
    CHECK ((status = 'held') = (hold_reason IS NOT NULL))
);
CREATE UNIQUE INDEX credit_order_session ON credit_order (mode, dodo_session_id)
    WHERE dodo_session_id IS NOT NULL;
CREATE UNIQUE INDEX credit_order_payment ON credit_order (mode, dodo_payment_id)
    WHERE dodo_payment_id IS NOT NULL;
CREATE UNIQUE INDEX credit_order_one_open ON credit_order (user_id, mode)
    WHERE status IN ('created','open');
CREATE INDEX credit_order_user ON credit_order (user_id, created_at DESC);

-- Every change of a balance, never rewritten. The balance of an account is the sum of `delta`
-- over its rows of the current billing mode, so a test-mode purchase never gives live credits.
-- A refund takes credits back even when they are already spent: the balance may go below zero,
-- and spending is refused while the balance is not enough.
-- `entry_key` makes an entry impossible to apply twice: one purchase per order, one refund entry
-- per Dodo refund.
CREATE TABLE credit_ledger (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    mode text NOT NULL CHECK (mode IN ('test','live')),
    kind text NOT NULL CHECK (kind IN ('purchase','refund','spend','spend_reversal','admin')),
    delta integer NOT NULL CHECK (delta <> 0),
    order_id uuid REFERENCES credit_order(id) ON DELETE RESTRICT,
    entry_key text NOT NULL CHECK (char_length(entry_key) BETWEEN 1 AND 200),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (mode, entry_key),
    CHECK (kind NOT IN ('purchase','refund') OR order_id IS NOT NULL),
    CHECK (kind <> 'purchase' OR (delta > 0 AND entry_key = 'purchase:' || order_id::text)),
    CHECK (kind <> 'refund' OR (delta < 0 AND entry_key LIKE 'refund:%')),
    CHECK (kind <> 'spend' OR delta < 0),
    CHECK (kind <> 'spend_reversal' OR delta > 0)
);
CREATE INDEX credit_ledger_user ON credit_ledger (user_id, mode, id DESC);
CREATE INDEX credit_ledger_order ON credit_ledger (order_id) WHERE order_id IS NOT NULL;

-- Append-only, with no exception, like the wallet history of 0032. An erased account keeps its
-- auth_user row (migration 0051), so its orders and ledger rows stay, as billing's rows do
-- (0079): they hold no name and no address. What could point at the person, the bodies of Dodo's
-- events, is emptied by src/server/account-erasure.ts.
CREATE FUNCTION credit_ledger_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'credit_ledger_is_append_only' USING ERRCODE = '23514';
END $$;
CREATE TRIGGER credit_ledger_append_only BEFORE UPDATE OR DELETE ON credit_ledger
    FOR EACH ROW EXECUTE FUNCTION credit_ledger_append_only();
