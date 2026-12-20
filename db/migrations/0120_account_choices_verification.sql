-- Nalog, izbori, ljudi, verifikacija (boards Postavke, Vidljivost, Vrste-obavijesti,
-- Verifikacija). Additive only.

-- Five more choices, all on until the person turns one off: two kinds of push ("Novosti
-- AhiBizza", "Nalog i sigurnost") and what her public profile counts (reviews, reels, badges).
-- push_news is only kept: nothing sends news yet.
ALTER TABLE auth_account_preferences
  ADD COLUMN push_news boolean NOT NULL DEFAULT true,
  ADD COLUMN push_account boolean NOT NULL DEFAULT true,
  ADD COLUMN show_reviews boolean NOT NULL DEFAULT true,
  ADD COLUMN show_reels boolean NOT NULL DEFAULT true,
  ADD COLUMN show_badges boolean NOT NULL DEFAULT true;

-- "Zatraži verifikaciju": a request the administration reads with the others (reference: the
-- asking account's id). It grants nothing; the decision stays the administration's own step.
-- The rows go with the account like every other support request (actor_id, ON DELETE CASCADE).
ALTER TABLE support_request
  DROP CONSTRAINT support_request_subject_check,
  ADD CONSTRAINT support_request_subject_check
    CHECK (subject IN ('deletion','person','business','review','conversation','help','reel','warning',
                       'job_ad','job_profile','partner_rating','verification'));

-- The two queueing functions as they were (0119); 'business' ("Djelatnost odobrena", "vraćena
-- na doradu") follows the choice "Nalog i sigurnost". The bell row and every e-mail stay.
CREATE OR REPLACE FUNCTION push_queue_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM auth_account_preferences ap
    WHERE ap.user_id=NEW.recipient_id
      AND ((NEW.kind='reel' AND NOT ap.push_reels)
        OR (NEW.kind IN ('service','rental','stay') AND NOT ap.push_bookings)
        OR (NEW.kind IN ('connection','job','partnership','badge') AND NOT ap.push_connections)
        OR (NEW.kind='offer' AND NOT ap.push_offers)
        OR (NEW.kind='review' AND NOT ap.push_messages)
        OR (NEW.kind='business' AND NOT ap.push_account))
  ) THEN
    RETURN NEW;
  END IF;
  INSERT INTO push_delivery(device_id,kind,activity_id)
    SELECT d.id,'activity',NEW.id
    FROM push_device d JOIN auth_session s ON s.id=d.session_id AND s."userId"=d.user_id
    WHERE d.user_id=NEW.recipient_id AND s."expiresAt">clock_timestamp()
    ON CONFLICT (device_id,activity_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION native_push_queue_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM auth_account_preferences ap
    WHERE ap.user_id=NEW.recipient_id
      AND ((NEW.kind='reel' AND NOT ap.push_reels)
        OR (NEW.kind IN ('service','rental','stay') AND NOT ap.push_bookings)
        OR (NEW.kind IN ('connection','job','partnership','badge') AND NOT ap.push_connections)
        OR (NEW.kind='offer' AND NOT ap.push_offers)
        OR (NEW.kind='review' AND NOT ap.push_messages)
        OR (NEW.kind='business' AND NOT ap.push_account))
  ) THEN
    RETURN NEW;
  END IF;
  INSERT INTO push_delivery(native_device_id,kind,activity_id)
    SELECT d.id,'activity',NEW.id
    FROM native_push_device d JOIN auth_session s ON s.id=d.session_id AND s."userId"=d.user_id
    WHERE d.user_id=NEW.recipient_id AND d.enabled AND s."expiresAt">clock_timestamp()
    ON CONFLICT (native_device_id,activity_id) DO NOTHING;
  RETURN NEW;
END;
$$;
