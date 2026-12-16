-- Fixed choices for vehicles and stay units (the owner's request of 2026-12-16: "Trebaš mu
-- napraviti jednu bazu koju on to samo izabere"). The same lists are in src/lib/unit-choices.ts,
-- which the server validates against; these checks hold them in the database too.
--
-- Safe on a live database with rows: the new columns are empty or '{}' for every existing row,
-- and the wider list of unit types keeps 'room' and 'apartment'.

ALTER TABLE rental_vehicle
    ADD COLUMN body text CONSTRAINT rental_vehicle_body_check
        CHECK (body IN ('sedan','hatchback','karavan','suv','kombi','kabriolet','pickup')),
    ADD COLUMN doors smallint CONSTRAINT rental_vehicle_doors_check CHECK (doors BETWEEN 2 AND 5),
    -- shortcut: a CHECK cannot refuse a value listed twice; the server does, and stores each once.
    ADD COLUMN extras text[] NOT NULL DEFAULT '{}' CONSTRAINT rental_vehicle_extras_check
        CHECK (extras <@ ARRAY['klima','gps','djecje_sjediste','neograniceni_km']::text[]
               AND cardinality(extras) <= 4);

-- The type check of 0017 has no name of its own, so it is found by its text.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'stay_unit'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%apartment%'
  LOOP
    EXECUTE format('ALTER TABLE stay_unit DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE stay_unit
    ADD CONSTRAINT stay_unit_type_check
        CHECK (type IN ('room','apartment','studio','suite','penthouse','house')),
    ADD COLUMN amenities text[] NOT NULL DEFAULT '{}' CONSTRAINT stay_unit_amenities_check
        CHECK (amenities <@ ARRAY['jacuzzi','vlastito_kupatilo','zajednicko_kupatilo','balkon',
               'pogled_na_more','kuhinja','klima','wifi','parking','tv','kucni_ljubimci',
               'dorucak']::text[]
               AND cardinality(amenities) <= 12);
