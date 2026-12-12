-- How many people a stay is asked for (owner's decision of 2026-12-12, "ok radi"): the request
-- carries adults and children, and a unit may say how many people it takes at most.

-- "Najviše osoba": optional. A unit without it has no limit of its own; the request is then held
-- only by the technical ceiling below (99 people).
ALTER TABLE stay_unit ADD COLUMN max_guests smallint CHECK (max_guests BETWEEN 1 AND 99);

-- Requests sent before this migration, and periods the owner closed by hand, carry no count:
-- both columns stay empty there. A request with a count has at least one adult. Both halves say
-- IS NOT NULL themselves: a CHECK lets an unknown through, so a count with one half empty would
-- otherwise pass.
ALTER TABLE stay_booking
    ADD COLUMN adults smallint,
    ADD COLUMN children smallint,
    ADD CONSTRAINT stay_booking_guests CHECK (
        (adults IS NULL AND children IS NULL)
        OR (kind='customer' AND adults IS NOT NULL AND children IS NOT NULL
            AND adults BETWEEN 1 AND 99 AND children BETWEEN 0 AND 98 AND adults+children<=99)
    );
