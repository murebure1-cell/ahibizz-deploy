-- "Ponuda" on a business (the owner's "Da može" of 2026-12-18 to the plan Proizvod / Usluga /
-- Dodatak; limits of 2026-12-16: Basic 3, Startup 10, Business 20 per business, add-ons count).
-- A product (a menu dish, a chair, a car for sale) is asked about by message; nothing is bought in
-- the app. An add-on (a child seat, a trailer) goes with chosen vehicles, rooms or services.
-- Photos are slots of the business gallery, as on stay units.
--
-- Safe on a live database with rows: a new table, and two new columns on booking_service that are
-- empty for every existing service.

CREATE TABLE business_offer_item (
    id uuid PRIMARY KEY,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('product','addon')),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    description text NOT NULL CHECK (char_length(description) BETWEEN 20 AND 1000),
    photo_slots smallint[] NOT NULL DEFAULT '{}'
        CHECK (cardinality(photo_slots) <= 8 AND photo_slots <@ ARRAY[1,2,3,4,5,6,7,8]::smallint[]),
    price_minor integer NOT NULL CHECK (price_minor BETWEEN 0 AND 10000000),
    price_unit text NOT NULL CHECK (price_unit IN ('piece','day','hour','night')),
    -- Vehicle, stay unit or booking service ids of the same business; only an add-on has them.
    applies_to uuid[] NOT NULL DEFAULT '{}'
        CHECK (cardinality(applies_to) <= 200 AND (kind='addon' OR cardinality(applies_to)=0)),
    enabled boolean NOT NULL DEFAULT true,
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX business_offer_item_business ON business_offer_item (business_id, created_at, id);

ALTER TABLE booking_service
    ADD COLUMN description text CONSTRAINT booking_service_description_check
        CHECK (char_length(description) BETWEEN 1 AND 1000),
    ADD COLUMN photo_slots smallint[] NOT NULL DEFAULT '{}' CONSTRAINT booking_service_photo_slots_check
        CHECK (cardinality(photo_slots) <= 8 AND photo_slots <@ ARRAY[1,2,3,4,5,6,7,8]::smallint[]);
