-- The profile with tabs and the livelier "Analitika" (the owner's decision of 2026-12-23): taps on
-- the business's own web page are counted, opens that came from a paid place are a source of
-- their own, and the owner sees which part of the business people open most.
--
-- business_part_day keeps a number per business, day and part, like the counts of 0060, 0063 and
-- 0123: no visitor, no address, no device.
--
-- Safe on a live database with rows: two CHECKs replaced by the same lists with one value added,
-- one new table, one function and trigger for it. No existing row is changed.
ALTER TABLE business_touch_day
  DROP CONSTRAINT business_touch_day_kind_check,
  ADD CONSTRAINT business_touch_day_kind_check
    CHECK (kind IN ('call', 'message', 'map', 'web'));

ALTER TABLE business_source_day
  DROP CONSTRAINT business_source_day_source_check,
  ADD CONSTRAINT business_source_day_source_check
    CHECK (source IN ('search', 'category', 'map', 'reels', 'sponsored', 'other'));

CREATE TABLE business_part_day (
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    day date NOT NULL,
    part text NOT NULL CHECK (part IN ('gallery', 'menu', 'products', 'services', 'vehicles', 'rooms', 'meat', 'reviews')),
    views integer NOT NULL DEFAULT 0 CHECK (views >= 0),
    PRIMARY KEY (business_id, day, part)
);

-- A removed business keeps its row (0031), so the cascade above never runs for it (as in 0123).
CREATE FUNCTION erase_part_views_of_removed_business() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_part_day WHERE business_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_part_views_of_removed_business AFTER UPDATE OF deleted_at ON directory_business
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION erase_part_views_of_removed_business();
