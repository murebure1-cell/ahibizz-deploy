-- "Akcije s QR kodom" (docs/RAST.md, section 3; the owner's "kreni s akcijama" of 2026-12-16).
-- A published business announces a discount or a gift; a customer at the counter scans the code
-- shown on the business's own screen and gets a confirmation to show the cashier. AhiBizz never
-- takes or moves money here: the cashier applies the discount at the till. Nothing here grants a
-- mark, a membership or anything else.
CREATE TABLE business_offer (
    id uuid PRIMARY KEY,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    title text NOT NULL CHECK (
        title = btrim(title) AND char_length(title) BETWEEN 2 AND 50 AND title !~ '[[:cntrl:]]'
    ),
    -- percent: value is 5..50; amount: value is in fenings (1 KM = 100); gift: gift names it.
    kind text NOT NULL CHECK (kind IN ('percent', 'amount', 'gift')),
    value integer,
    gift text CHECK (
        gift = btrim(gift) AND char_length(gift) BETWEEN 2 AND 60 AND gift !~ '[[:cntrl:]]'
    ),
    terms text CHECK (terms = btrim(terms) AND char_length(terms) BETWEEN 1 AND 300),
    -- How often one person may use it: once, once a day or once a week (Sarajevo's clock).
    repeat text NOT NULL CHECK (repeat IN ('once', 'daily', 'weekly')),
    starts_on date NOT NULL,
    ends_on date NOT NULL,
    -- The most uses in all, if the business set one.
    max_total integer CHECK (max_total BETWEEN 1 AND 100000),
    -- The key of the code on the counter screen, which changes every 30 seconds. Never shown.
    code_key bytea NOT NULL CHECK (octet_length(code_key) = 32),
    -- Ended by the business before its last day; an ended offer never starts again.
    ended_at timestamptz,
    created_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (ends_on >= starts_on AND ends_on - starts_on <= 30),
    CHECK (
        (kind = 'percent' AND value BETWEEN 5 AND 50 AND gift IS NULL)
        OR (kind = 'amount' AND value BETWEEN 100 AND 100000 AND gift IS NULL)
        OR (kind = 'gift' AND value IS NULL AND gift IS NOT NULL)
    )
);
CREATE INDEX business_offer_business_idx ON business_offer (business_id, ends_on DESC);
CREATE INDEX business_offer_live_idx ON business_offer (ends_on) WHERE ended_at IS NULL;

-- One use of an offer by one person. The unique key on (offer, person, period) is what stops a
-- second use in the same period; the period is 'once', a day or the Monday of a week.
-- Who sees it: the person (her own uses) and the business (first name and initial, while the
-- offer runs and seven days after). The row is deleted 90 days after the offer's last day, and
-- with the person's account (ON DELETE CASCADE); only counts are kept.
CREATE TABLE business_offer_redemption (
    id uuid PRIMARY KEY,
    offer_id uuid NOT NULL REFERENCES business_offer(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    period text NOT NULL CHECK (period ~ '^(once|[0-9]{4}-[0-9]{2}-[0-9]{2})$'),
    -- Four characters the customer shows and the cashier sees on the counter screen.
    check_code text NOT NULL CHECK (check_code ~ '^[A-Z0-9]{4}$'),
    -- "Popust nije priznat": the customer says the business did not honour it.
    disputed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (offer_id, user_id, period)
);
CREATE INDEX business_offer_redemption_offer_idx ON business_offer_redemption (offer_id, created_at DESC);
CREATE INDEX business_offer_redemption_user_idx ON business_offer_redemption (user_id, created_at DESC);

-- What stays after the rows are deleted: uses a day, without people.
CREATE TABLE business_offer_daily (
    offer_id uuid NOT NULL REFERENCES business_offer(id) ON DELETE CASCADE,
    day date NOT NULL,
    uses integer NOT NULL CHECK (uses >= 0),
    PRIMARY KEY (offer_id, day)
);
