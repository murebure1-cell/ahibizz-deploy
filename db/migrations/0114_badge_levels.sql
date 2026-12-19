-- Bedževi djelatnosti s nivoima (docs/PROIZVOD.md 9b, the owner's decision of 2026-12-19; contract
-- of the same day): Top recenzije, Brz odgovor, Top saradnje, Tačan kao sat and Omiljena, each in
-- bronze, silver and gold. They are counted once a day from what the database already holds and
-- stored here, so that a level has a day it was earned, a month of grace when the figures fall,
-- a history, and the administration's revocation. Nothing here grants a mark: a badge is not a
-- verification and not Halal, it is never bought, and no membership or sponsored placement is
-- read when it is counted. "Najposjećenija" is deliberately absent: unique visitors a month are
-- not recorded (only daily view counts), so its rule cannot be counted honestly.
--
-- Safe on a live database with rows: only new tables, new functions and triggers for them, and
-- two CHECKs replaced by the same rules with the new kind added. No existing row is changed.

-- One row per level reached. The level held is the highest row without lost_at; the rows with
-- lost_at are the history ("osvojen u ...").
CREATE TABLE business_badge (
    id uuid PRIMARY KEY,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    badge text NOT NULL CHECK (badge IN ('top_reviews','fast_reply','top_partnerships','on_time','loved')),
    level text NOT NULL CHECK (level IN ('bronze','silver','gold')),
    -- The measured figures on the day of the award.
    value jsonb NOT NULL,
    earned_at timestamptz NOT NULL DEFAULT now(),
    -- The day the figures fell under this level; the level is lost a month later unless they return.
    below_since timestamptz,
    lost_at timestamptz,
    -- "Novi bedž" was shown to the owner. A lower level written together with a higher one is
    -- born seen, so that one award is announced once.
    seen_at timestamptz
);
CREATE UNIQUE INDEX business_badge_held_idx ON business_badge (business_id, badge, level)
    WHERE lost_at IS NULL;

-- The administration took a badge away (a set-up: false reviews, mutual recommendations). While
-- the row stands the badge is not shown and not awarded; restoring deletes the row.
CREATE TABLE business_badge_revocation (
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    badge text NOT NULL CHECK (badge IN ('top_reviews','fast_reply','top_partnerships','on_time','loved')),
    reason text NOT NULL CHECK (reason = btrim(reason) AND char_length(reason) BETWEEN 3 AND 300
        AND reason !~ '[[:cntrl:]]'),
    -- Emptied when that administration account is erased; the revocation itself stays.
    revoked_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    revoked_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (business_id, badge)
);

-- The once-a-day mark: the Sarajevo day the badges were last counted for.
CREATE TABLE business_badge_run (
    day date PRIMARY KEY,
    finished_at timestamptz NOT NULL DEFAULT now()
);

-- A removed business keeps its row (0031), so the cascades above never run for it. A trigger of
-- its own, as in 0112 and 0113, and not a line in the business erasure function. Nothing here is
-- personal data of an account, so the account erasure function needs no change.
CREATE FUNCTION erase_badges_of_removed_business() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_badge WHERE business_id=NEW.id;
    DELETE FROM business_badge_revocation WHERE business_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_badges_of_removed_business AFTER UPDATE OF deleted_at ON directory_business
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION erase_badges_of_removed_business();

-- Notifications: kind 'badge' beside every earlier kind and action (the list of 0113 in full).
ALTER TABLE account_activity
  DROP CONSTRAINT account_activity_kind_check,
  DROP CONSTRAINT account_activity_action_check;
ALTER TABLE account_activity
  ADD CONSTRAINT account_activity_kind_check CHECK (kind IN
    ('message','service','rental','stay','reel','connection','social_post','offer','admin','business','job',
     'partnership','badge')),
  ADD CONSTRAINT account_activity_action_check CHECK (
    (kind='message' AND action='message')
    OR (kind='reel' AND action IN ('published','rejected'))
    OR (kind IN ('service','rental','stay') AND action IN ('request','approve','decline','cancel','complete'))
    OR (kind='connection' AND action IN ('request','accept'))
    OR (kind='social_post' AND action='waiting')
    OR (kind='offer' AND action='published')
    OR (kind='admin' AND action IN ('business','changes','reel','review'))
    OR (kind='business' AND action IN ('published','returned'))
    OR (kind='job' AND action IN ('applied','answered','declined','hidden'))
    OR (kind='partnership' AND action IN ('request','confirm','hidden'))
    OR (kind='badge' AND action='earned')
  );

-- A newly reached level tells the owner of the business, once: the subject is the award. A lost
-- level and a revocation tell nobody.
CREATE FUNCTION account_activity_from_business_badge() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,owner_side)
  SELECT b.owner_user_id,'badge',NEW.id,1,'earned',b.id,true
  FROM directory_business b WHERE b.id=NEW.business_id AND b.deleted_at IS NULL
  ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER activity_after_business_badge AFTER INSERT ON business_badge
FOR EACH ROW WHEN (NEW.seen_at IS NULL) EXECUTE FUNCTION account_activity_from_business_badge();

-- The two queueing functions as they were (0113); 'badge' follows the choice for connections.
CREATE OR REPLACE FUNCTION push_queue_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM auth_account_preferences ap
    WHERE ap.user_id=NEW.recipient_id
      AND ((NEW.kind='reel' AND NOT ap.push_reels)
        OR (NEW.kind IN ('service','rental','stay') AND NOT ap.push_bookings)
        OR (NEW.kind IN ('connection','job','partnership','badge') AND NOT ap.push_connections)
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
        OR (NEW.kind IN ('connection','job','partnership','badge') AND NOT ap.push_connections)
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
