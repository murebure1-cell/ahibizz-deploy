-- Add-ons chosen in a request (the plan Proizvod / Usluga / Dodatak, "Da može" of 2026-12-18,
-- built on "Napravi dodatke"): a rental, stay or booking request keeps its own copy of each
-- chosen add-on (name, price, unit, quantity, total), so a later change or deletion of the add-on
-- does not change a request. Rentals and stays add the add-ons to their total; a booking entry keeps
-- the service price as it is and lists the add-ons beside it.
--
-- Safe on a live database with rows: every existing request gets an empty list and zero, and the
-- rewritten stay check accepts exactly the rows the old one did.

ALTER TABLE rental_booking
    ADD COLUMN addons jsonb NOT NULL DEFAULT '[]' CONSTRAINT rental_booking_addons_check
        CHECK (jsonb_typeof(addons)='array' AND jsonb_array_length(addons) <= 20);

ALTER TABLE booking_entry
    ADD COLUMN addons jsonb NOT NULL DEFAULT '[]' CONSTRAINT booking_entry_addons_check
        CHECK (jsonb_typeof(addons)='array' AND jsonb_array_length(addons) <= 20);

ALTER TABLE stay_booking
    ADD COLUMN addons jsonb NOT NULL DEFAULT '[]' CONSTRAINT stay_booking_addons_check
        CHECK (jsonb_typeof(addons)='array' AND jsonb_array_length(addons) <= 20),
    ADD COLUMN addons_minor bigint NOT NULL DEFAULT 0 CONSTRAINT stay_booking_addons_minor_check
        CHECK (addons_minor >= 0);

-- The kind check of 0017 ties the total to the nightly price; it has no name of its own, so it is
-- found by its text and written again with the add-ons in the total.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'stay_booking'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%check_out - check_in%'
  LOOP
    EXECUTE format('ALTER TABLE stay_booking DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE stay_booking ADD CONSTRAINT stay_booking_kind_total_check
    CHECK ((kind='customer' AND customer_id=actor_user_id AND customer_id IS NOT NULL AND customer_name IS NOT NULL
            AND total_minor=price_minor::bigint*(check_out-check_in)+addons_minor)
        OR (kind='block' AND customer_id IS NULL AND customer_name IS NULL AND status IN ('confirmed','cancelled')
            AND total_minor=0 AND addons_minor=0));
