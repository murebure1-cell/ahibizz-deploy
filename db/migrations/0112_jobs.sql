-- Poslovi (docs/PROIZVOD.md 9c, the owner's decisions; contract of 2026-12-19): a published
-- business announces a job ad, a member keeps one job profile and applies with it, the owner
-- answers ("Piši") or declines. Nothing here grants a mark: no verification, no Halal, nothing is
-- bought, and no membership or sponsored placement changes what a business or a member may do.
--
-- Safe on a live database with rows: only new tables, new functions and triggers on them, and
-- three CHECKs replaced by the same rules with the new names added. No existing row is changed.

CREATE TABLE job_ad (
    id uuid PRIMARY KEY,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    -- The key the owner's screen made for this ad: the same key again is the same ad.
    create_key uuid NOT NULL,
    title text NOT NULL CHECK (title = btrim(title) AND char_length(title) BETWEEN 3 AND 80
        AND title !~ '[[:cntrl:]]'),
    work_time text NOT NULL CHECK (work_time IN ('full','part','weekend','seasonal')),
    hours_note text CHECK (hours_note = btrim(hours_note) AND char_length(hours_note) BETWEEN 1 AND 40
        AND hours_note !~ '[[:cntrl:]]'),
    experience text NOT NULL CHECK (experience IN ('none','preferred','required')),
    -- NULL reads "Po dogovoru". Free text: AhiBizz handles no money here.
    salary text CHECK (salary = btrim(salary) AND char_length(salary) BETWEEN 1 AND 60
        AND salary !~ '[[:cntrl:]]'),
    -- Lines are kept; every other control character is refused.
    description text NOT NULL CHECK (description = btrim(description)
        AND char_length(description) BETWEEN 10 AND 2000
        AND description !~ '[\x01-\x09\x0b-\x1f\x7f]'),
    -- "Za sestre": the owner's own statement and a filter, never a verification.
    women_only boolean NOT NULL DEFAULT false,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    published_at timestamptz NOT NULL DEFAULT now(),
    -- Thirty days from publishing; "expired" is read from this, never stored.
    expires_at timestamptz NOT NULL,
    closed_at timestamptz,
    -- The administration's hide after a report; never a delete.
    hidden_at timestamptz,
    UNIQUE (business_id, create_key),
    CHECK (expires_at > published_at)
);
CREATE INDEX job_ad_active_idx ON job_ad (published_at DESC) WHERE closed_at IS NULL AND hidden_at IS NULL;
CREATE INDEX job_ad_business_idx ON job_ad (business_id, published_at DESC);

-- One job profile a member. Others see it only while `visible`; an employer she applied to sees
-- it as it stands. Phone and e-mail are not part of it.
CREATE TABLE job_profile (
    user_id text PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE,
    visible boolean NOT NULL DEFAULT true,
    headline text NOT NULL CHECK (headline = btrim(headline) AND char_length(headline) BETWEEN 2 AND 80
        AND headline !~ '[[:cntrl:]]'),
    city text NOT NULL CHECK (city = btrim(city) AND char_length(city) BETWEEN 2 AND 80
        AND city !~ '[[:cntrl:]]'),
    experience text CHECK (experience = btrim(experience) AND char_length(experience) BETWEEN 1 AND 60
        AND experience !~ '[[:cntrl:]]'),
    availability text[] NOT NULL CHECK (cardinality(availability) BETWEEN 1 AND 5
        AND availability <@ ARRAY['full','part','weekend','seasonal','now']),
    category_id uuid REFERENCES directory_category(id) ON DELETE SET NULL,
    about text CHECK (about = btrim(about) AND char_length(about) BETWEEN 1 AND 1000
        AND about !~ '[\x01-\x09\x0b-\x1f\x7f]'),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_profile_visible_idx ON job_profile (updated_at DESC) WHERE visible;

-- One application a person and ad. Withdrawn rows stay so a second application is the same row.
CREATE TABLE job_application (
    id uuid PRIMARY KEY,
    ad_id uuid NOT NULL REFERENCES job_ad(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','talking','declined','withdrawn')),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    status_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (ad_id, user_id)
);
CREATE INDEX job_application_user_idx ON job_application (user_id, created_at DESC);
CREATE INDEX job_application_ad_idx ON job_application (ad_id, status, created_at DESC);

CREATE TABLE job_ad_saved (
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    ad_id uuid NOT NULL REFERENCES job_ad(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, ad_id)
);
CREATE INDEX job_ad_saved_ad_idx ON job_ad_saved (ad_id);

-- Erasure. An erased account keeps its auth_user row (0051), so the cascades above never run for
-- it; a removed business keeps its row too (0031). Triggers of their own, as in 0095, and not
-- lines in erase_account_content() / erase_business_content(): those functions are replaced whole
-- by every migration that adds to them and stand in one of two bodies since 0101.
CREATE FUNCTION erase_jobs_of_erased_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM job_application WHERE user_id=NEW.id;
    DELETE FROM job_ad_saved WHERE user_id=NEW.id;
    DELETE FROM job_profile WHERE user_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_jobs_of_erased_account AFTER UPDATE OF erased_at ON auth_user
    FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL)
    EXECUTE FUNCTION erase_jobs_of_erased_account();

CREATE FUNCTION erase_jobs_of_removed_business() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM job_ad WHERE business_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_jobs_of_removed_business AFTER UPDATE OF deleted_at ON directory_business
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION erase_jobs_of_removed_business();

-- Notifications: kind 'job' beside every earlier kind and action (the list of 0110 in full).
ALTER TABLE account_activity
  DROP CONSTRAINT account_activity_kind_check,
  DROP CONSTRAINT account_activity_action_check;
ALTER TABLE account_activity
  ADD CONSTRAINT account_activity_kind_check CHECK (kind IN
    ('message','service','rental','stay','reel','connection','social_post','offer','admin','business','job')),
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
  );

-- An application tells the ad's owner; the owner's answer or decline tells the applicant. The
-- subject is the application. A blocked pair gets nothing, in either direction.
CREATE FUNCTION account_activity_from_job_application() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  ad_business uuid;
  ad_owner text;
  act text;
BEGIN
  IF TG_OP='UPDATE' AND NEW.status=OLD.status THEN RETURN NEW; END IF;
  act := CASE NEW.status WHEN 'waiting' THEN 'applied' WHEN 'talking' THEN 'answered'
                         WHEN 'declined' THEN 'declined' END;
  IF act IS NULL THEN RETURN NEW; END IF;
  SELECT a.business_id, b.owner_user_id INTO ad_business, ad_owner
    FROM job_ad a JOIN directory_business b ON b.id=a.business_id WHERE a.id=NEW.ad_id;
  IF ad_owner IS NULL OR people_contact_blocked(NEW.user_id, ad_owner) THEN RETURN NEW; END IF;
  INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,owner_side)
  VALUES (CASE WHEN act='applied' THEN ad_owner ELSE NEW.user_id END,'job',NEW.id,NEW.version,act,
          ad_business,act='applied')
  ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER activity_after_job_application AFTER INSERT OR UPDATE OF status ON job_application
FOR EACH ROW EXECUTE FUNCTION account_activity_from_job_application();

-- The administration hid an ad: its owner is told in the bell (no e-mail). The subject is the ad.
CREATE FUNCTION account_activity_from_job_ad() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,owner_side)
  SELECT b.owner_user_id,'job',NEW.id,NEW.version,'hidden',b.id,true
    FROM directory_business b WHERE b.id=NEW.business_id
  ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER activity_after_job_ad AFTER UPDATE OF hidden_at ON job_ad
FOR EACH ROW WHEN (OLD.hidden_at IS NULL AND NEW.hidden_at IS NOT NULL)
EXECUTE FUNCTION account_activity_from_job_ad();

-- The two queueing functions as they were (0103); 'job' follows the choice for connections.
CREATE OR REPLACE FUNCTION push_queue_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM auth_account_preferences ap
    WHERE ap.user_id=NEW.recipient_id
      AND ((NEW.kind='reel' AND NOT ap.push_reels)
        OR (NEW.kind IN ('service','rental','stay') AND NOT ap.push_bookings)
        OR (NEW.kind IN ('connection','job') AND NOT ap.push_connections)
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
        OR (NEW.kind IN ('connection','job') AND NOT ap.push_connections)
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

-- Reporting an ad (reference: the ad's id) or a job profile (reference: the person's id).
ALTER TABLE support_request
  DROP CONSTRAINT support_request_subject_check,
  ADD CONSTRAINT support_request_subject_check
    CHECK (subject IN ('deletion','person','business','review','conversation','help','reel','warning',
                       'job_ad','job_profile'));
