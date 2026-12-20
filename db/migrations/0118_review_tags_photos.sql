-- Recenzije, second round (boards Djelatnost-dalje, Sve-recenzije, Recenzija). Additive only.

-- "Ukusno", "Ljubazni", "Čisto", "Brzo", "Dobra cijena": the words a member ticks on his review.
ALTER TABLE business_review
    ADD COLUMN tags text[] NOT NULL DEFAULT '{}'
        CONSTRAINT business_review_tags_check CHECK (
            tags <@ ARRAY['tasty','friendly','clean','fast','good_price']::text[]
            AND cardinality(tags) <= 5);

-- Up to three photos on a member's own review, public with it. They are not the proof
-- (business_review_proof, seen by the administration only). The version comes from one sequence,
-- so a photo put back into an emptied slot never repeats an address a cache still holds.
CREATE SEQUENCE business_review_photo_version AS integer;
CREATE TABLE business_review_photo (
    review_id uuid NOT NULL REFERENCES business_review(id) ON DELETE CASCADE,
    slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 3),
    bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 1600),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 1200),
    version integer NOT NULL DEFAULT nextval('business_review_photo_version'),
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (review_id, slot)
);
ALTER SEQUENCE business_review_photo_version OWNED BY business_review_photo.version;

-- A hidden or withdrawn review loses its photos, whoever hid it (moderation, a report, the
-- author). A deleted review and an erased account take them by the cascade above
-- (erase_account_content deletes the member's reviews).
CREATE FUNCTION business_review_photo_drop() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_review_photo WHERE review_id = NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER business_review_photo_drop AFTER UPDATE OF hidden, withdrawn ON business_review
    FOR EACH ROW WHEN (NEW.hidden OR NEW.withdrawn) EXECUTE FUNCTION business_review_photo_drop();
