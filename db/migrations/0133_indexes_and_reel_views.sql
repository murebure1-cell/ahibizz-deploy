-- A business's vehicle and stay requests, a member's own reviews and the people who saved a
-- business were found by reading the whole table; each gets its index. The rows that keep one
-- viewer of a Reel from being counted twice in a day stayed for good, though nothing reads them
-- once the Reel has ended (the count itself is business_reel.view_count and stays): they now go
-- with the Reel, and those of the Reels that ended before this migration go here.
CREATE INDEX rental_business_idx ON rental_booking (business_id);
CREATE INDEX stay_business_idx ON stay_booking (business_id);
CREATE INDEX business_review_author_idx ON business_review (author_user_id);
CREATE INDEX business_favorite_business_idx ON business_favorite (business_id);

-- The function of 0122 with the last DELETE added; its trigger stays.
CREATE OR REPLACE FUNCTION erase_reel_marks_of_ended_reel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_reel_saved WHERE reel_id=NEW.id;
    DELETE FROM business_reel_comment WHERE reel_id=NEW.id;
    DELETE FROM business_reel_view WHERE reel_id=NEW.id;
    RETURN NULL;
END $$;

DELETE FROM business_reel_view v USING business_reel r
    WHERE r.id=v.reel_id AND r.status<>'published';
