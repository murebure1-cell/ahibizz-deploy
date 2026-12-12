-- The order of a business's gallery, chosen by its owner (the owner's decision of 2026-12-12).
-- A gallery photo keeps its place (slot 1 to 8): rooms, cars and the photo's own address name it
-- by that number, so moving a photo must not renumber anything. The order is therefore a list of
-- places kept on the business, and every reader sorts the gallery by it.
-- A photo the list does not name follows the named ones by its place number. Every business
-- starts with an empty list, so each gallery reads exactly as before until its owner moves a
-- photo; no existing row is rewritten here.
CREATE FUNCTION directory_gallery_order_valid(slots integer[]) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
    SELECT COALESCE(array_ndims(slots), 1) = 1
       AND cardinality(slots) <= 8
       AND slots <@ ARRAY[1,2,3,4,5,6,7,8]
       AND (SELECT count(DISTINCT slot) FROM unnest(slots) AS slot) = cardinality(slots)
$$;
ALTER TABLE directory_business
    ADD COLUMN gallery_order integer[] NOT NULL DEFAULT '{}'
    CONSTRAINT directory_business_gallery_order_valid
        CHECK (directory_gallery_order_valid(gallery_order));
