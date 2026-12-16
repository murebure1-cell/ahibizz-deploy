-- "Popust na kasi" (the owner's "napravi popust na kasi" of 2026-12-16; docs/RAST.md, section 5).
-- At the till the business picks a percentage and shows a code; a signed-in customer scans it
-- once, within two minutes, and gets the same "Popust potvrđen" as for an offer. AhiBizz takes and
-- moves no money, and the amount of the purchase is not recorded. Nothing here grants a mark.
CREATE TABLE business_counter_discount (
    id uuid PRIMARY KEY,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    percent integer NOT NULL CHECK (percent BETWEEN 5 AND 50),
    -- SHA-256 of the code in the QR; the code itself is never stored.
    token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    created_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    -- The one use. Who used it is seen by the business as a first name and an initial for 7 days.
    redeemed_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    redeemed_at timestamptz,
    check_code text CHECK (check_code ~ '^[A-Z0-9]{4}$'),
    -- "Popust nije priznat": the customer says the business did not honour it.
    disputed_at timestamptz,
    CHECK (expires_at > created_at AND expires_at <= created_at + interval '2 minutes'),
    CHECK ((redeemed_at IS NULL) = (check_code IS NULL))
);
CREATE INDEX business_counter_discount_business_idx ON business_counter_discount (business_id, created_at DESC);
CREATE INDEX business_counter_discount_user_idx ON business_counter_discount (redeemed_by, redeemed_at DESC)
    WHERE redeemed_by IS NOT NULL;
