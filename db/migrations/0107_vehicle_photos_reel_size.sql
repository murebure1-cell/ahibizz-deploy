-- The owner's decisions of 2026-12-18 ("Napravi obje"):
-- 1. A vehicle shows up to eight gallery photos, like a stay unit. photo_slot stays the first of
--    them, so clients that only know one photo keep working.
-- 2. A Reel may be up to 100 MB (was 24 MB): a phone video of a minute is larger than 24 MB.
--    The length limit of 90 seconds stays.
--
-- Safe on a live database with rows: every vehicle's existing photo becomes its first photo, and
-- the wider Reel checks accept every row the old ones did.

ALTER TABLE rental_vehicle
    ADD COLUMN photo_slots smallint[] NOT NULL DEFAULT '{}' CONSTRAINT rental_vehicle_photo_slots_check
        CHECK (cardinality(photo_slots) <= 8 AND photo_slots <@ ARRAY[1,2,3,4,5,6,7,8]::smallint[]);
UPDATE rental_vehicle SET photo_slots=ARRAY[photo_slot] WHERE photo_slot IS NOT NULL;
ALTER TABLE rental_vehicle ADD CONSTRAINT rental_vehicle_photo_first_check
    CHECK (photo_slot IS NOT DISTINCT FROM photo_slots[1]);

-- The checks of 0044 have no names of their own, so they are found by their text.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conrelid::regclass AS tab, conname FROM pg_constraint
    WHERE contype = 'c'
      AND ((conrelid = 'business_reel'::regclass AND pg_get_constraintdef(oid) LIKE '%source_size%')
        OR (conrelid = 'business_reel_part'::regclass AND pg_get_constraintdef(oid) LIKE '%part_index%'))
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', c.tab, c.conname);
  END LOOP;
END $$;

-- 100 MB in parts of 768 KiB is 134 parts (0..133); -1 is the poster.
ALTER TABLE business_reel ADD CONSTRAINT business_reel_source_size_check
    CHECK (source_size BETWEEN 32 AND 104857600);
ALTER TABLE business_reel_part ADD CONSTRAINT business_reel_part_part_index_check
    CHECK (part_index BETWEEN -1 AND 133);
