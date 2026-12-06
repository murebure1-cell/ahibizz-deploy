-- A review may be of any length (the owner's decision of 2026-12-06: a short recommendation such
-- as "Topla preporuka" must go through). The rule of 0072 stays as it was in everything else: the
-- visit day, the unchanging author, the single confirmation of a guest review, and no review of
-- one's own business. The text itself stays 1 to 2000 characters by the column's own check (0012).
CREATE OR REPLACE FUNCTION business_review_validate_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.version <> 1 OR NEW.withdrawn OR NEW.hidden OR NEW.guest_confirmed_at IS NOT NULL THEN
            RAISE EXCEPTION 'review_invalid_initial_state' USING ERRCODE = '23514';
        END IF;
        IF NEW.visit_date IS NULL OR NEW.visit_date > current_date + 1 THEN
            RAISE EXCEPTION 'review_visit_date_required' USING ERRCODE = '23514';
        END IF;
    ELSE
        IF NEW.id <> OLD.id OR NEW.business_id <> OLD.business_id
           OR NEW.author_user_id IS DISTINCT FROM OLD.author_user_id
           OR NEW.guest_name IS DISTINCT FROM OLD.guest_name
           OR NEW.guest_email IS DISTINCT FROM OLD.guest_email
           OR NEW.created_at <> OLD.created_at OR NEW.version <> OLD.version + 1
           OR (OLD.guest_confirmed_at IS NOT NULL
               AND NEW.guest_confirmed_at IS DISTINCT FROM OLD.guest_confirmed_at)
           OR (NEW.visit_date IS DISTINCT FROM OLD.visit_date
               AND (NEW.author_user_id IS NULL OR NEW.visit_date IS NULL
                    OR NEW.visit_date > current_date + 1)) THEN
            RAISE EXCEPTION 'review_invalid_change' USING ERRCODE = '23514';
        END IF;
        IF NEW.body IS DISTINCT FROM OLD.body THEN
            IF NEW.visit_date IS NULL THEN
                RAISE EXCEPTION 'review_visit_date_required' USING ERRCODE = '23514';
            END IF;
        END IF;
    END IF;
    IF TG_OP = 'INSERT' OR NEW.rating IS DISTINCT FROM OLD.rating OR NEW.body IS DISTINCT FROM OLD.body
       OR (OLD.withdrawn AND NOT NEW.withdrawn) THEN
        IF NEW.author_user_id IS NOT NULL AND EXISTS (
               SELECT 1 FROM directory_business WHERE id = NEW.business_id
               AND owner_user_id = NEW.author_user_id)
           OR NEW.author_user_id IS NULL AND EXISTS (
               SELECT 1 FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id
               WHERE b.id = NEW.business_id AND lower(u.email) = lower(NEW.guest_email)) THEN
            RAISE EXCEPTION 'review_self_review' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
