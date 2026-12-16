-- Obavijesti o novim akcijama (the owner's "napravi obavijesti za nove akcije" of 2026-12-16;
-- docs/RAST.md, "Obavijesti bez spama" and section 3). When an offer starts, the people who follow
-- the business (business_favorite) and the people whose profile city is the business's city get a
-- row in the notification list; the activity triggers queue the push as for every other kind.
-- Who sends it, when and to how many is decided by src/server/offers/notify.ts: never between
-- 22 and 7 o'clock in Sarajevo (it waits for the morning), at most two offers a person a day.
-- A person may switch offers off; an absent preference row means on, as for the other kinds.
ALTER TABLE auth_account_preferences
  ADD COLUMN push_offers boolean NOT NULL DEFAULT true;

-- When the offer was announced; an offer is announced once.
ALTER TABLE business_offer ADD COLUMN notified_at timestamptz;
-- Offers that started before this migration are not announced after the fact.
UPDATE business_offer SET notified_at=now();
CREATE INDEX business_offer_unannounced_idx ON business_offer (starts_on) WHERE notified_at IS NULL;

ALTER TABLE account_activity
  DROP CONSTRAINT account_activity_kind_check,
  DROP CONSTRAINT account_activity_action_check,
  ADD CONSTRAINT account_activity_kind_check
    CHECK (kind IN ('message','service','rental','stay','reel','connection','social_post','offer')),
  ADD CONSTRAINT account_activity_action_check CHECK (
    (kind='message' AND action='message')
    OR (kind='reel' AND action IN ('published','rejected'))
    OR (kind IN ('service','rental','stay') AND action IN ('request','approve','decline','cancel','complete'))
    OR (kind='connection' AND action IN ('request','accept'))
    OR (kind='social_post' AND action='waiting')
    OR (kind='offer' AND action='published')
  );
-- The day count of the two-a-day limit reads a person's offer rows of one day.
CREATE INDEX account_activity_offer_day ON account_activity (recipient_id, created_at) WHERE kind='offer';

-- The two queueing functions as they were (0082), with the new choice beside the others.
CREATE OR REPLACE FUNCTION push_queue_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM auth_account_preferences ap
    WHERE ap.user_id=NEW.recipient_id
      AND ((NEW.kind='reel' AND NOT ap.push_reels)
        OR (NEW.kind IN ('service','rental','stay') AND NOT ap.push_bookings)
        OR (NEW.kind='connection' AND NOT ap.push_connections)
        OR (NEW.kind='offer' AND NOT ap.push_offers))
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
        OR (NEW.kind='connection' AND NOT ap.push_connections)
        OR (NEW.kind='offer' AND NOT ap.push_offers))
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
