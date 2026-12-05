-- Web membership billing through Dodo Payments (codex/ZADATAK-6-DODO.md, section 4): orders,
-- subscriptions, the payments ledger with refunds, periods and Dodo's ledger entries, the signed
-- webhook's inbox, and the queue of the Basic year-end reminders. Nothing here charges anybody:
-- with AHIBIZZ_BILLING off the tables stay empty. A package never grants an identity or Halal
-- badge.

-- Free Basic year for every member, not only pre-registered ones (9.3, D2).
ALTER TABLE account_free_period DROP CONSTRAINT account_free_period_source_check;
ALTER TABLE account_free_period ADD CONSTRAINT account_free_period_source_check
    CHECK (source IN ('preregistration','first-access'));

CREATE TABLE billing_free_term (
    user_id text PRIMARY KEY REFERENCES account_free_period(user_id) ON DELETE CASCADE,
    lapses_at timestamptz NOT NULL
);

CREATE TABLE billing_customer (
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    mode text NOT NULL CHECK (mode IN ('test','live')),
    dodo_customer_id text NOT NULL CHECK (dodo_customer_id ~ '^[A-Za-z0-9_-]{1,128}$'),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, mode),
    UNIQUE (mode, dodo_customer_id)
);

CREATE TABLE billing_order (
    id uuid PRIMARY KEY,
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    request_id uuid NOT NULL,
    mode text NOT NULL CHECK (mode IN ('test','live')),
    package text NOT NULL CHECK (package IN ('basic','startup','business')),
    product_id text NOT NULL CHECK (product_id ~ '^pdt_[A-Za-z0-9_-]{1,100}$'),
    amount_minor integer NOT NULL CHECK (amount_minor IN (1529,2551,4597)),
    currency text NOT NULL CHECK (currency = 'EUR'),
    trial_days integer NOT NULL DEFAULT 0 CHECK (trial_days BETWEEN 0 AND 366),
    theme text NOT NULL CHECK (theme IN ('dark','light')),
    retry boolean NOT NULL DEFAULT false,
    status text NOT NULL CHECK (status IN ('created','open','paid','failed','abandoned','held')),
    hold_reason text CHECK (hold_reason IS NULL OR char_length(hold_reason) BETWEEN 1 AND 60),
    dodo_session_id text CHECK (dodo_session_id IS NULL OR dodo_session_id ~ '^cks_[A-Za-z0-9_-]{1,100}$'),
    checkout_url text CHECK (checkout_url IS NULL OR char_length(checkout_url) <= 500),
    dodo_payment_id text,
    dodo_subscription_id text,
    last_verified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, request_id),
    CHECK (package = 'basic' OR trial_days = 0),
    CHECK (status NOT IN ('open','paid') OR dodo_session_id IS NOT NULL),
    CHECK ((status = 'held') = (hold_reason IS NOT NULL))
);
CREATE UNIQUE INDEX billing_order_session ON billing_order (mode, dodo_session_id)
    WHERE dodo_session_id IS NOT NULL;
CREATE UNIQUE INDEX billing_order_one_open ON billing_order (user_id, mode)
    WHERE status IN ('created','open');
CREATE INDEX billing_order_user ON billing_order (user_id, created_at DESC);

CREATE TABLE billing_subscription (
    id uuid PRIMARY KEY,
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    mode text NOT NULL CHECK (mode IN ('test','live')),
    dodo_subscription_id text NOT NULL CHECK (dodo_subscription_id ~ '^[A-Za-z0-9_-]{1,128}$'),
    order_id uuid NOT NULL UNIQUE REFERENCES billing_order(id) ON DELETE RESTRICT,
    package text NOT NULL CHECK (package IN ('basic','startup','business')),
    product_id text NOT NULL,
    status text NOT NULL CHECK (status IN
        ('pending','active','past_due','on_hold','paused','cancelled','failed','expired')),
    trial boolean NOT NULL DEFAULT false,
    cancel_at_period_end boolean NOT NULL DEFAULT false,
    paid_through timestamptz,
    granted boolean NOT NULL DEFAULT false,
    refund_revoked_at timestamptz,
    cancelled_at timestamptz,
    -- A package change the member asked for, applied by Dodo at the next billing date.
    scheduled_package text CHECK (scheduled_package IS NULL OR scheduled_package IN ('basic','startup','business')),
    scheduled_effective_at timestamptz,
    -- The card of the latest succeeded payment, for the line "Visa •••• 4242". Never a full number.
    card_network text CHECK (card_network IS NULL OR card_network ~ '^[a-z_]{1,30}$'),
    card_last4 text CHECK (card_last4 IS NULL OR card_last4 ~ '^[0-9]{4}$'),
    last_event_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (mode, dodo_subscription_id),
    CHECK ((scheduled_package IS NULL) = (scheduled_effective_at IS NULL)),
    CHECK (scheduled_package IS NULL OR scheduled_package <> package)
);
CREATE UNIQUE INDEX billing_subscription_one_live ON billing_subscription (user_id, mode)
    WHERE status IN ('pending','active','past_due','on_hold','paused');
CREATE INDEX billing_subscription_granted ON billing_subscription (paid_through) WHERE granted;

CREATE TABLE billing_payment (
    id uuid PRIMARY KEY,
    mode text NOT NULL CHECK (mode IN ('test','live')),
    dodo_payment_id text NOT NULL CHECK (dodo_payment_id ~ '^[A-Za-z0-9_-]{1,128}$'),
    user_id text REFERENCES auth_user(id) ON DELETE RESTRICT,
    order_id uuid REFERENCES billing_order(id) ON DELETE RESTRICT,
    subscription_id uuid REFERENCES billing_subscription(id) ON DELETE RESTRICT,
    -- The package this payment paid for; null while the payment is failed, cancelled or held.
    package text CHECK (package IS NULL OR package IN ('basic','startup','business')),
    status text NOT NULL CHECK (status IN ('succeeded','failed','cancelled','held')),
    hold_reason text CHECK (hold_reason IS NULL OR char_length(hold_reason) BETWEEN 1 AND 60),
    gross_minor integer NOT NULL CHECK (gross_minor >= 0),
    currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    tax_minor integer,
    settlement_minor integer,
    settlement_currency text CHECK (settlement_currency IS NULL OR settlement_currency ~ '^[A-Z]{3}$'),
    settlement_tax_minor integer,
    fee_minor integer,
    fee_currency text CHECK (fee_currency IS NULL OR fee_currency ~ '^[A-Z]{3}$'),
    fees_synced_at timestamptz,
    fee_sync_attempts integer NOT NULL DEFAULT 0,
    refunded_minor integer NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
    dispute_status text,
    charge_type text CHECK (charge_type IS NULL OR char_length(charge_type) BETWEEN 1 AND 30),
    error_code text CHECK (error_code IS NULL OR char_length(error_code) BETWEEN 1 AND 80),
    paid_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (mode, dodo_payment_id),
    CHECK ((status = 'held') = (hold_reason IS NOT NULL))
);
CREATE INDEX billing_payment_subscription ON billing_payment (subscription_id, paid_at DESC);
CREATE INDEX billing_payment_user_paid ON billing_payment (user_id, paid_at DESC)
    WHERE status = 'succeeded' AND gross_minor > 0;
CREATE INDEX billing_payment_fee_sync ON billing_payment (created_at)
    WHERE status = 'succeeded' AND fees_synced_at IS NULL;

CREATE TABLE billing_refund (
    id uuid PRIMARY KEY,
    mode text NOT NULL CHECK (mode IN ('test','live')),
    dodo_refund_id text NOT NULL CHECK (dodo_refund_id ~ '^[A-Za-z0-9_-]{1,128}$'),
    payment_id uuid NOT NULL REFERENCES billing_payment(id) ON DELETE RESTRICT,
    status text NOT NULL CHECK (status IN ('succeeded','failed','pending','review')),
    amount_minor integer CHECK (amount_minor IS NULL OR amount_minor >= 0),
    currency text,
    is_partial boolean NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (mode, dodo_refund_id)
);

CREATE TABLE billing_ledger_entry (
    mode text NOT NULL CHECK (mode IN ('test','live')),
    dodo_entry_id text NOT NULL,
    payment_id uuid NOT NULL REFERENCES billing_payment(id) ON DELETE RESTRICT,
    event_type text NOT NULL,
    amount bigint NOT NULL,
    currency text NOT NULL,
    is_credit boolean NOT NULL,
    dodo_created_at timestamptz NOT NULL,
    PRIMARY KEY (mode, dodo_entry_id)
);

CREATE TABLE billing_period (
    subscription_id uuid NOT NULL REFERENCES billing_subscription(id) ON DELETE RESTRICT,
    sequence integer NOT NULL CHECK (sequence >= 1),
    kind text NOT NULL CHECK (kind IN ('trial','paid')),
    payment_id uuid UNIQUE REFERENCES billing_payment(id) ON DELETE RESTRICT,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    PRIMARY KEY (subscription_id, sequence),
    CHECK (ends_at > starts_at),
    CHECK ((kind = 'paid') = (payment_id IS NOT NULL))
);

CREATE TABLE billing_webhook_inbox (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    mode text NOT NULL CHECK (mode IN ('test','live')),
    event_id text NOT NULL CHECK (event_id ~ '^[A-Za-z0-9_-]{1,128}$'),
    event_type text NOT NULL CHECK (char_length(event_type) BETWEEN 1 AND 80),
    event_at timestamptz NOT NULL,
    body text NOT NULL CHECK (octet_length(body) <= 131072),
    body_sha256 text NOT NULL CHECK (body_sha256 ~ '^[a-f0-9]{64}$'),
    user_id text REFERENCES auth_user(id) ON DELETE RESTRICT,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processed','ignored','held')),
    outcome text CHECK (outcome IS NULL OR char_length(outcome) BETWEEN 1 AND 60),
    attempts integer NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    received_at timestamptz NOT NULL DEFAULT now(),
    processed_at timestamptz,
    resolved_at timestamptz,
    resolved_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
    resolution_note text CHECK (resolution_note IS NULL OR char_length(resolution_note) BETWEEN 1 AND 500),
    UNIQUE (mode, event_id)
);
CREATE INDEX billing_webhook_inbox_due ON billing_webhook_inbox (next_attempt_at) WHERE status = 'pending';
CREATE INDEX billing_webhook_inbox_held ON billing_webhook_inbox (received_at)
    WHERE status = 'held' AND resolved_at IS NULL;

CREATE TABLE billing_notice_mail (
    id uuid PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('free-30','free-7','free-ended')),
    recipient_user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    term_end timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    failures integer NOT NULL DEFAULT 0 CHECK (failures BETWEEN 0 AND 12),
    claim_id uuid,
    accepted_at timestamptz,
    skipped_at timestamptz,
    CHECK (accepted_at IS NULL OR skipped_at IS NULL),
    UNIQUE (kind, recipient_user_id, term_end)
);
CREATE INDEX billing_notice_mail_due ON billing_notice_mail (next_attempt_at)
    WHERE accepted_at IS NULL AND skipped_at IS NULL;

-- A package change written by billing: no human actor, the subscription that caused it.
ALTER TABLE account_package_decision
    ADD COLUMN billing_subscription_id uuid REFERENCES billing_subscription(id) ON DELETE RESTRICT,
    ADD CONSTRAINT account_package_decision_source_check
        CHECK (billing_subscription_id IS NULL OR actor_user_id IS NULL);
