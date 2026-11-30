-- How many rooms/apartments (stay_unit) and vehicles (rental_vehicle) one business may list now
-- follows the owner's package (owner's decision of 2026-11-30): Basic 1, Startup 3, Business as
-- many as he wants. The services count the active rows against the package; the database keeps
-- only a technical ceiling of 200 active rows per business through the slot numbers.
-- Widening the range keeps every existing row valid (all slots are 1 or 2 today). The unique
-- slot per business and the archived/slot check from 0016 and 0017 stay as they are.
ALTER TABLE stay_unit DROP CONSTRAINT IF EXISTS stay_unit_free_slot_check;
ALTER TABLE stay_unit ADD CONSTRAINT stay_unit_free_slot_check
    CHECK (free_slot BETWEEN 1 AND 200);

ALTER TABLE rental_vehicle DROP CONSTRAINT IF EXISTS rental_vehicle_free_slot_check;
ALTER TABLE rental_vehicle ADD CONSTRAINT rental_vehicle_free_slot_check
    CHECK (free_slot BETWEEN 1 AND 200);

-- The two checks above carry PostgreSQL's own names for the column checks of 0016 and 0017. If a
-- database ever named them differently, the old range would survive next to the new one; stop
-- the migration then instead of leaving the limit at 2 unnoticed. PostgreSQL stores the old check
-- as CHECK (((free_slot >= 1) AND (free_slot <= 2))) and the new one with "free_slot <= 200", so
-- the pattern ends at the closing parenthesis to match only the old upper bound.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid IN ('stay_unit'::regclass, 'rental_vehicle'::regclass)
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ~ 'free_slot <= 2\)'
  ) THEN
    RAISE EXCEPTION 'an old free_slot range check is still present';
  END IF;
END
$$;
