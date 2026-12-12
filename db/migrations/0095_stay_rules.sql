-- House rules and the cancellation rule of a business that hosts guests (owner's decision of
-- 2026-12-12, "ok radi"). They are the business's own statements, shown as such: AhiBizz takes no
-- money for a stay and does not carry the rules out. One row for all units of a business; every
-- part is optional and a part that is not entered is not shown.
CREATE TABLE stay_rules (
    business_id uuid PRIMARY KEY REFERENCES directory_business(id) ON DELETE CASCADE,
    version integer NOT NULL DEFAULT 1 CHECK (version>=1),
    -- Until how many days before arrival a request may be cancelled; 0 is the arrival day itself.
    cancel_days smallint CHECK (cancel_days IN (0,1,3,7,14)),
    cancel_note text CHECK (length(cancel_note) BETWEEN 1 AND 300),
    check_in_from text CHECK (check_in_from ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    check_out_until text CHECK (check_out_until ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    smoking text CHECK (smoking IN ('allowed','outside','forbidden')),
    pets text CHECK (pets IN ('allowed','ask','forbidden')),
    gatherings text CHECK (gatherings IN ('allowed','ask','forbidden')),
    quiet_from text CHECK (quiet_from ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    quiet_until text CHECK (quiet_until ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    extra_rules text CHECK (length(extra_rules) BETWEEN 1 AND 1000),
    updated_at timestamptz NOT NULL DEFAULT now(),
    -- Quiet hours are a pair: from and until, or neither.
    CHECK ((quiet_from IS NULL)=(quiet_until IS NULL)),
    -- A note explains a chosen rule; it does not stand alone.
    CHECK (cancel_note IS NULL OR cancel_days IS NOT NULL)
);

-- The rules are the owner's content of the business and go when the business is removed for good.
-- A trigger of its own, not a line in erase_business_content(): that function is replaced whole by
-- every migration that adds to it, so a line here could be lost to one written at the same time.
-- Removal sets deleted_at once and cannot be undone (0031), so this runs once per business.
CREATE FUNCTION erase_stay_rules_of_removed_business() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM stay_rules WHERE business_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_stay_rules_of_removed_business AFTER UPDATE OF deleted_at ON directory_business
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION erase_stay_rules_of_removed_business();

-- What the guest was shown when the request was sent stays with the request: the business may
-- change its rule later, and the guest's own screens keep saying the one that was read. Requests
-- from before this migration, blocks, and requests to a business without a rule carry none.
ALTER TABLE stay_booking
    ADD COLUMN cancel_days smallint,
    ADD COLUMN cancel_note text,
    ADD CONSTRAINT stay_booking_cancel_rule CHECK (
        (cancel_days IS NULL AND cancel_note IS NULL)
        OR (kind='customer' AND cancel_days IS NOT NULL AND cancel_days IN (0,1,3,7,14)
            AND (cancel_note IS NULL OR length(cancel_note) BETWEEN 1 AND 300))
    );
