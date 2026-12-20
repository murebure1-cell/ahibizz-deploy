-- Saradnje i ocjena partnera (docs/PROIZVOD.md 9d, the owner's decisions of 2026-12-19; contract
-- of the same day): a business names another business on AhiBizz as its supplier or its buyer,
-- the other side confirms or declines, and each side of a confirmed partnership may rate the
-- other. Nothing here grants a mark: no verification, no Halal, nothing is bought, and no
-- membership or sponsored placement changes what a business may do. A partner rating is not a
-- customer review: it lives in its own table and no customer-review average ever reads it.
--
-- Safe on a live database with rows: only new tables, new functions and triggers on them, and
-- three CHECKs replaced by the same rules with the new names added. No existing row is changed.

CREATE TABLE business_partnership (
    id uuid PRIMARY KEY,
    buyer_business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    supplier_business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    -- The side that proposed it; the other side confirms. No person is stored: whoever owns the
    -- business at the time of a call acts for it.
    requester_business_id uuid NOT NULL,
    -- What is supplied ("Junetina", "Teletina"): 1-6 short lines, each checked by the reader.
    items text[] NOT NULL CHECK (cardinality(items) BETWEEN 1 AND 6
        AND array_position(items, NULL) IS NULL
        AND char_length(array_to_string(items, '')) BETWEEN 2 AND 240
        AND array_to_string(items, ' ') !~ '[[:cntrl:]]'),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','declined','ended')),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    requested_at timestamptz NOT NULL DEFAULT now(),
    confirmed_at timestamptz,
    closed_at timestamptz,
    reminded_at timestamptz,
    CHECK (buyer_business_id <> supplier_business_id),
    CHECK (requester_business_id IN (buyer_business_id, supplier_business_id))
);
-- One open row a pair, whichever side proposed and whichever is the buyer.
CREATE UNIQUE INDEX business_partnership_open_pair_idx ON business_partnership
    (LEAST(buyer_business_id, supplier_business_id), GREATEST(buyer_business_id, supplier_business_id))
    WHERE status IN ('pending','confirmed');
CREATE INDEX business_partnership_buyer_idx ON business_partnership (buyer_business_id, status);
CREATE INDEX business_partnership_supplier_idx ON business_partnership (supplier_business_id, status);

-- One rating a side and partnership, changeable. It counts and shows only while the partnership
-- is confirmed and the administration has not hidden it.
CREATE TABLE business_partner_rating (
    partnership_id uuid NOT NULL REFERENCES business_partnership(id) ON DELETE CASCADE,
    rater_business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    rated_business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    quality smallint NOT NULL CHECK (quality BETWEEN 1 AND 5),
    reliability smallint NOT NULL CHECK (reliability BETWEEN 1 AND 5),
    delivery smallint NOT NULL CHECK (delivery BETWEEN 1 AND 5),
    communication smallint NOT NULL CHECK (communication BETWEEN 1 AND 5),
    recommends boolean NOT NULL,
    comment text CHECK (comment = btrim(comment) AND char_length(comment) BETWEEN 1 AND 500
        AND comment !~ '[[:cntrl:]]'),
    -- The administration's hide after a report; never a delete.
    hidden boolean NOT NULL DEFAULT false,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (partnership_id, rater_business_id),
    CHECK (rater_business_id <> rated_business_id)
);
CREATE INDEX business_partner_rating_rated_idx ON business_partner_rating (rated_business_id);

-- A removed business keeps its row (0031), so the cascades above never run for it. A trigger of
-- its own, as in 0112, and not a line in the business erasure function. Nothing here is personal
-- data of an account, so the account erasure function needs no change.
CREATE FUNCTION erase_partnerships_of_removed_business() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM business_partnership WHERE NEW.id IN (buyer_business_id, supplier_business_id);
    RETURN NULL;
END $$;
CREATE TRIGGER erase_partnerships_of_removed_business AFTER UPDATE OF deleted_at ON directory_business
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION erase_partnerships_of_removed_business();

-- Notifications: kind 'partnership' beside every earlier kind and action (the list of 0112 in full).
ALTER TABLE account_activity
  DROP CONSTRAINT account_activity_kind_check,
  DROP CONSTRAINT account_activity_action_check;
ALTER TABLE account_activity
  ADD CONSTRAINT account_activity_kind_check CHECK (kind IN
    ('message','service','rental','stay','reel','connection','social_post','offer','admin','business','job',
     'partnership')),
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
  );

-- A proposal, and each reminder of it, tells the owner of the named business; a confirmation
-- tells the owner of the business that proposed. A decline and an end tell nobody. The subject
-- is the partnership and the row's business is the recipient's own. The version makes a reminder
-- a row of its own. Owners who blocked each other get nothing.
CREATE FUNCTION account_activity_from_partnership() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  act text;
  named uuid;
  target uuid;
  target_owner text;
  sender_owner text;
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'pending' THEN RETURN NEW; END IF;
    act := 'request';
  ELSIF OLD.status='pending' AND NEW.status='confirmed' THEN
    act := 'confirm';
  ELSIF OLD.status='pending' AND NEW.status='pending'
        AND NEW.reminded_at IS DISTINCT FROM OLD.reminded_at THEN
    act := 'request';
  ELSE
    RETURN NEW;
  END IF;
  named := CASE WHEN NEW.requester_business_id=NEW.buyer_business_id
                THEN NEW.supplier_business_id ELSE NEW.buyer_business_id END;
  target := CASE WHEN act='confirm' THEN NEW.requester_business_id ELSE named END;
  SELECT owner_user_id INTO target_owner FROM directory_business WHERE id=target;
  SELECT owner_user_id INTO sender_owner FROM directory_business
    WHERE id=CASE WHEN act='confirm' THEN named ELSE NEW.requester_business_id END;
  IF target_owner IS NULL OR sender_owner IS NULL
     OR people_contact_blocked(sender_owner, target_owner) THEN
    RETURN NEW;
  END IF;
  INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,owner_side)
  VALUES (target_owner,'partnership',NEW.id,NEW.version,act,target,true)
  ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER activity_after_partnership AFTER INSERT OR UPDATE OF version ON business_partnership
FOR EACH ROW EXECUTE FUNCTION account_activity_from_partnership();

-- The two queueing functions as they were (0112); 'partnership' follows the choice for connections.
CREATE OR REPLACE FUNCTION push_queue_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM auth_account_preferences ap
    WHERE ap.user_id=NEW.recipient_id
      AND ((NEW.kind='reel' AND NOT ap.push_reels)
        OR (NEW.kind IN ('service','rental','stay') AND NOT ap.push_bookings)
        OR (NEW.kind IN ('connection','job','partnership') AND NOT ap.push_connections)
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
        OR (NEW.kind IN ('connection','job','partnership') AND NOT ap.push_connections)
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

-- Reporting a partner rating (reference: "<partnership id>_<rater business id>").
ALTER TABLE support_request
  DROP CONSTRAINT support_request_subject_check,
  ADD CONSTRAINT support_request_subject_check
    CHECK (subject IN ('deletion','person','business','review','conversation','help','reel','warning',
                       'job_ad','job_profile','partner_rating'));
