-- "Statistika" as drawn for the Play app (docs: API.md 5.8, 2026-12-20): opens that came from a
-- reel are a source of their own, and the owner sees from which towns visitors come.
--
-- business_city_day keeps a number per business, day and town, like the counts of 0060 and 0063:
-- no visitor, no address, no device. The town is the one a signed-in member shows on her own
-- public profile; a guest, a hidden profile and a hidden town are never counted. The owner is
-- shown a town only from five opens in the period (src/server/account-analytics.ts).
--
-- Safe on a live database with rows: one CHECK replaced by the same list with 'reels' added, one
-- new table, one function and trigger for it. No existing row is changed.
ALTER TABLE business_source_day
  DROP CONSTRAINT business_source_day_source_check,
  ADD CONSTRAINT business_source_day_source_check
    CHECK (source IN ('search', 'category', 'map', 'reels', 'other'));

CREATE TABLE business_city_day (
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    day date NOT NULL,
    city text NOT NULL CHECK (char_length(city) BETWEEN 1 AND 100 AND city = btrim(city)),
    views integer NOT NULL DEFAULT 0 CHECK (views >= 0),
    PRIMARY KEY (business_id, day, city)
);

-- A removed business keeps its row (0031), so the cascade above never runs for it. A trigger of
-- its own, as in 0112 to 0115.
CREATE FUNCTION erase_city_views_of_removed_business() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_city_day WHERE business_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_city_views_of_removed_business AFTER UPDATE OF deleted_at ON directory_business
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION erase_city_views_of_removed_business();
