-- Akcije i kasa for the Play app (boards Akcija-qr, Kasa-skeniraj, Nova-akcija, Sacuvano; contract
-- part 5.1 of 2026-12-19). The buyer shows a code and the seller scans it: the other way round of
-- the counter code of 0102, and both write the same business_offer_redemption row. An offer may
-- carry one picture of the business gallery, and a member may save an offer. AhiBizz still never
-- takes or moves money here, and nothing grants a mark or a membership.
--
-- Safe on a live database with rows: one nullable column, two new tables, new functions and
-- triggers on them. No existing row is changed.

-- A slot of the business gallery (directory_business_image, kind 'gallery'); the server checks
-- that the slot holds a picture when the offer is made.
ALTER TABLE business_offer ADD COLUMN photo_slot smallint CHECK (photo_slot BETWEEN 1 AND 8);

-- The buyer's pass: valid two minutes and for one use. Only the SHA-256 of the long token (the
-- QR) is stored; the four digits are for typing at the till and are unique among the live passes
-- of one business (the server picks them under a lock a business). A newer pass of the same
-- buyer and offer ends the earlier one (ended_at). Once used, the pass keeps the check code and
-- the time for the buyer's screen.
CREATE TABLE business_offer_pass (
    id uuid PRIMARY KEY,
    offer_id uuid NOT NULL REFERENCES business_offer(id) ON DELETE CASCADE,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    code text NOT NULL CHECK (code ~ '^[0-9]{4}$'),
    expires_at timestamptz NOT NULL,
    ended_at timestamptz,
    used_at timestamptz,
    check_code text CHECK (check_code ~ '^[A-Z0-9]{4}$'),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((used_at IS NULL) = (check_code IS NULL))
);
CREATE INDEX business_offer_pass_code_idx ON business_offer_pass (business_id, code) WHERE used_at IS NULL;
CREATE INDEX business_offer_pass_user_idx ON business_offer_pass (user_id, created_at DESC);
CREATE INDEX business_offer_pass_offer_idx ON business_offer_pass (offer_id);

-- A saved offer ("Sacuvano", tab Akcije). Only the member sees her own.
CREATE TABLE business_offer_saved (
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    offer_id uuid NOT NULL REFERENCES business_offer(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, offer_id)
);
CREATE INDEX business_offer_saved_offer_idx ON business_offer_saved (offer_id);

-- An erased account keeps its row (0051), so ON DELETE CASCADE above never runs for it; a removed
-- business keeps its row too (0031). Triggers of their own, as in 0112, and not lines in
-- erase_account_content() / erase_business_content(), which are replaced whole by later work.
CREATE FUNCTION erase_offer_passes_of_erased_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_offer_pass WHERE user_id=NEW.id;
    DELETE FROM business_offer_saved WHERE user_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_offer_passes_of_erased_account AFTER UPDATE OF erased_at ON auth_user
    FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL)
    EXECUTE FUNCTION erase_offer_passes_of_erased_account();

CREATE FUNCTION erase_offer_passes_of_removed_business() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_offer_pass WHERE business_id=NEW.id;
    DELETE FROM business_offer_saved s USING business_offer o
     WHERE o.id=s.offer_id AND o.business_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_offer_passes_of_removed_business AFTER UPDATE OF deleted_at ON directory_business
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION erase_offer_passes_of_removed_business();
