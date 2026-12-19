-- "Najposjećenija" (docs/PROIZVOD.md 9b, the owner's order of 2026-12-19 that every drawn badge
-- exists): the business with the most unique visitors of a calendar month in its town and
-- category holds the badge, in gold only, until the end of the month after. 0114 left it out
-- because only daily view counts were kept; this adds the least that lets it be counted honestly.
--
-- One row says that a signed-in, approved member opened a business that is not her own in that
-- month (Sarajevo's clock), once however often she came. No day, no hour, no IP, no device; a
-- guest is never written. Nobody reads a row but the count: not the business, not the
-- administration's screens. The daily badge run deletes the months it no longer needs (it reads
-- the running month and the one before).
--
-- Safe on a live database with rows: one new table, two functions and triggers for it, and two
-- CHECKs replaced by the same lists with the new badge added. No existing row is changed.
CREATE TABLE business_visitor_month (
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    -- The first day of the month.
    month date NOT NULL CHECK (extract(day FROM month) = 1),
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    PRIMARY KEY (business_id, month, user_id)
);
CREATE INDEX business_visitor_month_user_idx ON business_visitor_month (user_id);

-- An erased account keeps its auth_user row (0051) and a removed business its own (0031), so the
-- cascades above never run for them. Triggers of their own, as in 0112 and 0114.
CREATE FUNCTION erase_visits_of_erased_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_visitor_month WHERE user_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_visits_of_erased_account AFTER UPDATE OF erased_at ON auth_user
    FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL)
    EXECUTE FUNCTION erase_visits_of_erased_account();

CREATE FUNCTION erase_visits_of_removed_business() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_visitor_month WHERE business_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_visits_of_removed_business AFTER UPDATE OF deleted_at ON directory_business
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION erase_visits_of_removed_business();

ALTER TABLE business_badge
  DROP CONSTRAINT business_badge_badge_check,
  ADD CONSTRAINT business_badge_badge_check CHECK (badge IN
    ('top_reviews','fast_reply','top_partnerships','on_time','loved','most_visited'));
ALTER TABLE business_badge_revocation
  DROP CONSTRAINT business_badge_revocation_badge_check,
  ADD CONSTRAINT business_badge_revocation_badge_check CHECK (badge IN
    ('top_reviews','fast_reply','top_partnerships','on_time','loved','most_visited'));
