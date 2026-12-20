-- Najam i smještaj, reels i sačuvano, second round (contract parts 5.6 V1–V4 and 5.7, the
-- owner's order of 2026-12-19 that everything on the boards exists): a stay unit says how many
-- guests it takes, its bed and its area and gains two amenities; a member saves a Reel and
-- writes a comment under it; a comment can be reported. The count of a requested add-on (V1)
-- lives inside the existing addons JSON of a request and needs no column.
--
-- Safe on a live database with rows: three nullable columns, one CHECK replaced by the same
-- rule with a longer list, two new tables with their triggers, and the subject list of
-- support_request widened by one value. No existing row is changed. At the end one check of
-- 0121 is replaced by the rule it was meant to be (it refused every add-on).

-- "Gostiju", "Krevet", "Površina" on the board Dodaj-sobu. All optional; beds stays.
ALTER TABLE stay_unit
    ADD COLUMN guests smallint CONSTRAINT stay_unit_guests_check CHECK (guests BETWEEN 1 AND 20),
    ADD COLUMN bed_type text CONSTRAINT stay_unit_bed_type_check
        CHECK (bed_type IN ('single','double','twin','bunk','sofa')),
    ADD COLUMN area_m2 smallint CONSTRAINT stay_unit_area_m2_check CHECK (area_m2 BETWEEN 5 AND 1000),
    -- The list of 0106 with "Bez alkohola" and "Smjer kible"; src/lib/unit-choices.ts holds the same.
    DROP CONSTRAINT stay_unit_amenities_check,
    ADD CONSTRAINT stay_unit_amenities_check
        CHECK (amenities <@ ARRAY['jacuzzi','vlastito_kupatilo','zajednicko_kupatilo','balkon',
               'pogled_na_more','kuhinja','klima','wifi','parking','tv','kucni_ljubimci',
               'dorucak','bez_alkohola','smjer_kible']::text[]
               AND cardinality(amenities) <= 14);

-- A saved Reel is private to the member who saved it.
CREATE TABLE business_reel_saved (
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    reel_id uuid NOT NULL REFERENCES business_reel(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, reel_id)
);
CREATE INDEX business_reel_saved_reel_idx ON business_reel_saved (reel_id);

-- One line under a published Reel, public at once. request_key makes a repeated send return the
-- same comment.
CREATE TABLE business_reel_comment (
    id uuid PRIMARY KEY,
    reel_id uuid NOT NULL REFERENCES business_reel(id) ON DELETE CASCADE,
    author_user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    request_key uuid NOT NULL,
    body text NOT NULL CHECK (body = btrim(body) AND char_length(body) BETWEEN 1 AND 300
        AND body !~ '[[:cntrl:]]'),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (author_user_id, request_key)
);
CREATE INDEX business_reel_comment_reel_idx ON business_reel_comment (reel_id, created_at DESC, id);

-- An erased account keeps its row (0051), so the cascades above never run for it. Triggers of
-- their own, as in 0112 to 0116, and not lines in erase_account_content().
CREATE FUNCTION erase_reel_marks_of_erased_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_reel_saved WHERE user_id=NEW.id;
    DELETE FROM business_reel_comment WHERE author_user_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_reel_marks_of_erased_account AFTER UPDATE OF erased_at ON auth_user
    FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL)
    EXECUTE FUNCTION erase_reel_marks_of_erased_account();

-- A Reel that stops being published (expired after its 24 hours, withdrawn, removed, or its
-- business removed, which withdraws it: 0056) keeps its row. Nobody can read its comments or
-- its saves any more, so they go with it.
CREATE FUNCTION erase_reel_marks_of_ended_reel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_reel_saved WHERE reel_id=NEW.id;
    DELETE FROM business_reel_comment WHERE reel_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_reel_marks_of_ended_reel AFTER UPDATE OF status ON business_reel
    FOR EACH ROW WHEN (OLD.status = 'published' AND NEW.status <> 'published')
    EXECUTE FUNCTION erase_reel_marks_of_ended_reel();

-- Reporting a comment under a Reel (reference: the comment's id).
ALTER TABLE support_request
  DROP CONSTRAINT support_request_subject_check,
  ADD CONSTRAINT support_request_subject_check
    CHECK (subject IN ('deletion','person','business','review','conversation','help','reel','warning',
                       'job_ad','job_profile','partner_rating','verification','reel_comment'));

-- 0121 as first written ended its check on business_offer_item.quantity in "AND kind = 'product'",
-- false for every add-on also when the quantity is empty. 0121 now carries the right rule itself
-- (a quantity only on a product, and then 1 to 40 characters); this stays so that a database
-- migrated with the first 0121 ends the same. The check is found by its text (as in 0106).
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'business_offer_item'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%quantity%'
  LOOP
    EXECUTE format('ALTER TABLE business_offer_item DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE business_offer_item ADD CONSTRAINT business_offer_item_quantity_check
    CHECK (quantity IS NULL OR (kind = 'product' AND quantity = btrim(quantity)
        AND char_length(quantity) BETWEEN 1 AND 40 AND quantity !~ '[[:cntrl:]]'));
