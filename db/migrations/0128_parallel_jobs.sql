-- Jobs as a workshop has them (a car service's request of 2026-12-06, the owner's of 2026-12-21):
-- longer than four hours, over several days, and two cars at once. Additive only.

-- A service may take up to twelve hours. An entry the owner writes in lasts as long as she says,
-- up to the 31 days a block already could; a customer's still has its service's length.
ALTER TABLE booking_service DROP CONSTRAINT booking_service_duration_minutes_check;
ALTER TABLE booking_service ADD CONSTRAINT booking_service_duration_minutes_check
    CHECK (duration_minutes BETWEEN 15 AND 720 AND duration_minutes % 5 = 0);
ALTER TABLE booking_entry DROP CONSTRAINT booking_entry_duration_minutes_check;
ALTER TABLE booking_entry ADD CONSTRAINT booking_entry_duration_minutes_check
    CHECK (duration_minutes BETWEEN 1 AND 44640
        AND (kind = 'manual' OR (duration_minutes BETWEEN 15 AND 720 AND duration_minutes % 5 = 0)));

-- The owner said this one goes beside whatever is already there. Customers never can.
ALTER TABLE booking_entry
    ADD COLUMN parallel boolean NOT NULL DEFAULT false
        CONSTRAINT booking_entry_parallel_check CHECK (NOT parallel OR kind IN ('manual', 'block'));

-- As 0005 left it, except for such an entry, and for a change of an entry at its own time (an
-- answer to a request) when what stands beside it was put there on purpose.
CREATE OR REPLACE FUNCTION booking_reject_overlap() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM id FROM directory_business WHERE id = NEW.business_id FOR UPDATE;
    IF NEW.status IN ('requested', 'confirmed') AND NOT NEW.parallel AND EXISTS (
        SELECT 1 FROM booking_entry e
        WHERE e.business_id = NEW.business_id AND e.id <> NEW.id
          AND e.status IN ('requested', 'confirmed')
          AND e.starts_at < NEW.ends_at AND e.ends_at > NEW.starts_at
          AND NOT (e.parallel AND TG_OP = 'UPDATE'
              AND NEW.starts_at = OLD.starts_at AND NEW.ends_at = OLD.ends_at)
    ) THEN
        RAISE EXCEPTION 'booking_overlap' USING ERRCODE = '23P01';
    END IF;
    RETURN NEW;
END;
$$;
