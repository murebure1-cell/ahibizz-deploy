-- "Obavještenja" as the owner approved them on 2026-12-24 (board obavj-sve): "Novi na AhiBizzu" on
-- Fridays, "Tražiš …?" at most twice a month, a saved business's new reel, and "Tvoja sedmica" for
-- owners. At most one suggestion or offer a day and three in seven days (src/server/suggestions.ts).
--
-- Safe on a live database with rows: three new columns with a default, one new empty table, wider
-- checks, and the two queueing functions of 0120 with one rule changed.

ALTER TABLE auth_account_preferences
  ADD COLUMN push_services boolean NOT NULL DEFAULT true,
  ADD COLUMN push_saved boolean NOT NULL DEFAULT true,
  ADD COLUMN push_week boolean NOT NULL DEFAULT true;
-- Whoever switched offers off meant those of saved businesses too.
UPDATE auth_account_preferences SET push_saved=false WHERE NOT push_offers;

-- What one suggestion says. It names numbers and a town, never another member.
CREATE TABLE account_suggestion (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    action text NOT NULL CHECK (action IN ('new','service','saved','week')),
    day date NOT NULL,
    city text,
    category_id uuid REFERENCES directory_category(id) ON DELETE CASCADE,
    business_id uuid REFERENCES directory_business(id) ON DELETE CASCADE,
    amount integer NOT NULL CHECK (amount > 0),
    calls integer CHECK (calls >= 0),
    UNIQUE (recipient_id, action, day),
    CHECK ((action='service') = (category_id IS NOT NULL)),
    CHECK ((action IN ('saved','week')) = (business_id IS NOT NULL))
);

-- An erased account keeps its row (0051), so ON DELETE CASCADE never runs for it (as in 0134).
CREATE FUNCTION erase_suggestions_of_erased_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM account_suggestion WHERE recipient_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_suggestions_of_erased_account AFTER UPDATE OF erased_at ON auth_user
    FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL)
    EXECUTE FUNCTION erase_suggestions_of_erased_account();

-- The lists of 0134 in full, with 'suggestion' beside them.
ALTER TABLE account_activity
  DROP CONSTRAINT account_activity_kind_check,
  DROP CONSTRAINT account_activity_action_check,
  DROP CONSTRAINT account_activity_business_check;
ALTER TABLE account_activity
  ADD CONSTRAINT account_activity_kind_check CHECK (kind IN
    ('message','service','rental','stay','reel','connection','social_post','offer','admin','business','job',
     'partnership','badge','review','support','suggestion')),
  ADD CONSTRAINT account_activity_action_check CHECK (
    (kind='message' AND action='message')
    OR (kind='reel' AND action IN ('published','rejected'))
    OR (kind='service' AND action IN ('request','approve','decline','cancel','complete','reschedule','propose','reminder'))
    OR (kind IN ('rental','stay') AND action IN ('request','approve','decline','cancel','complete'))
    OR (kind='connection' AND action IN ('request','accept'))
    OR (kind='social_post' AND action='waiting')
    OR (kind='offer' AND action='published')
    OR (kind='admin' AND action IN ('business','changes','reel','review','problem','payment'))
    OR (kind='business' AND action IN ('published','returned'))
    OR (kind='job' AND action IN ('applied','answered','declined','hidden'))
    OR (kind='partnership' AND action IN ('request','confirm','hidden'))
    OR (kind='badge' AND action='earned')
    OR (kind='review' AND action IN ('reply','review'))
    OR (kind='support' AND action='reply')
    OR (kind='suggestion' AND action IN ('new','service','saved','week'))
  ),
  ADD CONSTRAINT account_activity_business_check CHECK (
    kind IN ('message','connection','support') OR action IN ('problem','payment')
    OR (kind='suggestion' AND action IN ('new','service'))
    OR business_id IS NOT NULL);

-- The two queueing functions of 0120. One rule changed: an offer of a business the person saved
-- follows "Sačuvane djelatnosti", any other offer "Akcije". A suggestion asks its own choice before
-- its row is written.
CREATE OR REPLACE FUNCTION push_queue_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM auth_account_preferences ap
    WHERE ap.user_id=NEW.recipient_id
      AND ((NEW.kind='reel' AND NOT ap.push_reels)
        OR (NEW.kind IN ('service','rental','stay') AND NOT ap.push_bookings)
        OR (NEW.kind IN ('connection','job','partnership','badge') AND NOT ap.push_connections)
        OR (NEW.kind='offer' AND NOT CASE WHEN EXISTS (SELECT 1 FROM business_favorite f
              WHERE f.user_id=NEW.recipient_id AND f.business_id=NEW.business_id AND f.saved)
            THEN ap.push_saved ELSE ap.push_offers END)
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
        OR (NEW.kind='offer' AND NOT CASE WHEN EXISTS (SELECT 1 FROM business_favorite f
              WHERE f.user_id=NEW.recipient_id AND f.business_id=NEW.business_id AND f.saved)
            THEN ap.push_saved ELSE ap.push_offers END)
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
