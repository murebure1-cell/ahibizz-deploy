-- Djelatnost, jelovnik i proizvodi, second round (contract part 5.6, the owner's order of
-- 2026-12-19 that everything on the boards exists): up to six subcategories a business, the
-- category flag "works by appointment", the menu as pictures or one PDF, and a product's
-- quantity. The new menu fields (group, description, photo, the meat of a dish, the supplier's
-- business) live inside the existing business_menu.items and .meat JSON and need no column.
--
-- Safe on a live database with rows: one CHECK replaced by the same rule with a higher number,
-- two new columns with defaults, one new table with its sequence, function and trigger. The only
-- rows changed are the three main categories that get the new flag.

-- "Biraj sve što radiš": the main subcategory and up to five more (0089 allowed two more). The
-- list stays where 0089 put it, so search, the home rows and the review of changes follow it
-- unchanged; no second place holds the same choice.
ALTER TABLE directory_business
  DROP CONSTRAINT directory_business_extra_subcategories,
  ADD CONSTRAINT directory_business_extra_subcategories CHECK (
    cardinality(extra_subcategory_ids) <= 5
    AND (cardinality(extra_subcategory_ids) = 0 OR subcategory_id IS NOT NULL)
    AND NOT (subcategory_id = ANY(extra_subcategory_ids))
    AND array_position(extra_subcategory_ids, NULL) IS NULL
  );

-- Businesses of this category work by appointment: the app shows the booking step when one is
-- made. A subcategory reads its parent's flag, like vehicle_rental (0016). Booking itself stays
-- open to every business; the flag grants and forbids nothing.
ALTER TABLE directory_category ADD COLUMN booking boolean NOT NULL DEFAULT false;
UPDATE directory_category SET booking = true
 WHERE parent_id IS NULL AND slug IN ('ljepota-i-zdravlje', 'zdravstvo', 'servisi');

-- "PDF ili slike": up to eight pictures (WebP, normalised like every upload) or one PDF kept as
-- sent, never both. The version comes from one sequence, so an address with ?v= never names two
-- different files, also after a page was removed and uploaded again.
CREATE SEQUENCE business_menu_file_version;
CREATE TABLE business_menu_file (
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    page smallint NOT NULL CHECK (page BETWEEN 1 AND 8),
    mime text NOT NULL CHECK (mime IN ('image/webp', 'application/pdf')),
    bytes bytea NOT NULL,
    version bigint NOT NULL DEFAULT nextval('business_menu_file_version'),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (business_id, page),
    CHECK ((mime = 'image/webp' AND octet_length(bytes) BETWEEN 1 AND 1048576)
        OR (mime = 'application/pdf' AND page = 1 AND octet_length(bytes) BETWEEN 5 AND 5242880))
);

-- A removed business keeps its row (0031), so the cascade above never runs for it. A trigger of
-- its own, as in 0112 to 0116.
CREATE FUNCTION erase_menu_file_of_removed_business() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_menu_file WHERE business_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_menu_file_of_removed_business AFTER UPDATE OF deleted_at ON directory_business
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION erase_menu_file_of_removed_business();

-- "50 ml", "1 kg": how much of a product the price is for. Products only.
-- "quantity IS NULL OR": without it the check is false for every add-on that already exists.
ALTER TABLE business_offer_item ADD COLUMN quantity text
    CONSTRAINT business_offer_item_quantity_check
    CHECK (quantity IS NULL OR (kind = 'product' AND quantity = btrim(quantity)
        AND char_length(quantity) BETWEEN 1 AND 40 AND quantity !~ '[[:cntrl:]]'));
