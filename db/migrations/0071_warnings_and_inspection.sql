-- Warnings, inspection and business suspension (the owner's decisions of 2026-11-30, drawn on
-- the board "Opomene, inspekcija i recenzije"; spec docs/OPOMENE-I-RECENZIJE.md section 3).
--
-- Anyone, a member or a guest, may report a business that breaks the AHI rules. The
-- administration then sends an inspector unannounced: a volunteer personal account that only the
-- administration marks, with the cities or areas he covers. The inspector visits and sends a
-- finding (confirmed or all fine, what was seen, the visit day, photos); he never learns who
-- reported and never gives a warning himself. Only the administration gives a warning, with the
-- rule, what was found and its source. Warnings are counted per business and do not expire: the
-- third suspends that business alone (hidden everywhere the public looks, kept as a draft); the
-- account and its other businesses stay. Suspending a whole account remains a separate, manual
-- action of the administration (auth_user.approval = 'suspended'); this migration only records
-- the reason. Nothing here lifts a suspension or revokes a warning: that waits for the owner.
--
-- Safe on a live database with rows: new tables, two nullable columns without defaults on
-- directory_business with CHECKs every existing row satisfies, one constraint swap on
-- support_request (as 0050) and CREATE OR REPLACE of erase_account_content.

-- 3.1 Inspectors -------------------------------------------------------------------------------
CREATE TABLE inspector (
    user_id text PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE,
    marked_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inspector_marked_by ON inspector (marked_by) WHERE marked_by IS NOT NULL;
CREATE TABLE inspector_area (
    user_id text NOT NULL REFERENCES inspector(user_id) ON DELETE CASCADE,
    area text NOT NULL CHECK (char_length(area) BETWEEN 2 AND 60 AND area = btrim(area)),
    PRIMARY KEY (user_id, area)
);
CREATE UNIQUE INDEX inspector_area_once ON inspector_area (user_id, lower(area));

-- Only an ordinary personal member can be an inspector. Approval and a confirmed address are
-- checked by the server when marking and at every task, not frozen here.
CREATE FUNCTION inspector_account_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth_user WHERE id = NEW.user_id AND role = 'member'
                 AND account_kind = 'personal' AND erased_at IS NULL) THEN
    RAISE EXCEPTION 'inspector_account_invalid' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER inspector_account_guard BEFORE INSERT ON inspector
    FOR EACH ROW EXECUTE FUNCTION inspector_account_guard();

-- 3.2 Reports of a business (anyone) -------------------------------------------------------------
-- No guest e-mail or name is stored: a guest report is anonymous by design.
CREATE TABLE business_report (
    id uuid PRIMARY KEY,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE RESTRICT,
    rule text NOT NULL CHECK (rule IN ('islamic_principles','forbidden_offer','meat_standard',
                                       'false_review','inaccurate_data','other')),
    details text NOT NULL
        CHECK (char_length(details) BETWEEN 20 AND 1000 AND details = btrim(details)),
    -- The member who reported; NULL for a guest and after the reporter's account is erased.
    reporter_user_id text REFERENCES auth_user(id) ON DELETE SET NULL,
    from_guest boolean NOT NULL,
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','inspecting','warned','dismissed')),
    decided_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
    decided_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (NOT from_guest OR reporter_user_id IS NULL),
    CHECK ((status IN ('warned','dismissed')) = (decided_at IS NOT NULL AND decided_by IS NOT NULL))
);
CREATE INDEX business_report_status ON business_report (status, created_at, id);
CREATE INDEX business_report_business ON business_report (business_id, created_at DESC);
CREATE UNIQUE INDEX business_report_member_open ON business_report (business_id, reporter_user_id)
    WHERE reporter_user_id IS NOT NULL AND status IN ('open','inspecting');
CREATE INDEX business_report_reporter ON business_report (reporter_user_id, created_at DESC)
    WHERE reporter_user_id IS NOT NULL;

-- 3.3 Inspections ----------------------------------------------------------------------------------
CREATE TABLE inspection (
    id uuid PRIMARY KEY,
    -- The administration's idempotency key.
    request_id uuid NOT NULL UNIQUE,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE RESTRICT,
    report_id uuid REFERENCES business_report(id) ON DELETE RESTRICT,
    inspector_user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    rule text NOT NULL CHECK (rule IN ('islamic_principles','forbidden_offer','meat_standard',
                                       'false_review','inaccurate_data','other')),
    -- The task as the administration wrote it; never the reporter's identity.
    brief text NOT NULL CHECK (char_length(brief) BETWEEN 10 AND 600 AND brief = btrim(brief)),
    status text NOT NULL DEFAULT 'assigned'
        CHECK (status IN ('assigned','reported','warned','closed','cancelled')),
    assigned_by text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    finding text CHECK (finding IN ('confirmed','all_fine')),
    observed text CHECK (char_length(observed) BETWEEN 10 AND 1000 AND observed = btrim(observed)),
    visited_on date,
    reported_at timestamptz,
    decided_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
    decided_at timestamptz,
    CHECK (status NOT IN ('assigned','cancelled')
           OR (finding IS NULL AND observed IS NULL AND visited_on IS NULL AND reported_at IS NULL)),
    CHECK (status NOT IN ('reported','warned','closed')
           OR (finding IS NOT NULL AND observed IS NOT NULL AND visited_on IS NOT NULL
               AND reported_at IS NOT NULL)),
    CHECK ((status IN ('warned','closed','cancelled')) = (decided_at IS NOT NULL AND decided_by IS NOT NULL)),
    CHECK (status <> 'warned' OR finding = 'confirmed')
    -- No CHECK compares visited_on with assigned_at: timestamptz::date depends on the session
    -- time zone and is not allowed in a CHECK. The server checks the visit day.
);
CREATE INDEX inspection_inspector ON inspection (inspector_user_id, status, assigned_at DESC);
CREATE INDEX inspection_status ON inspection (status, assigned_at, id);
CREATE INDEX inspection_business ON inspection (business_id, assigned_at DESC);
CREATE UNIQUE INDEX inspection_report_active ON inspection (report_id)
    WHERE report_id IS NOT NULL AND status IN ('assigned','reported');
CREATE TABLE inspection_image (
    inspection_id uuid NOT NULL REFERENCES inspection(id) ON DELETE CASCADE,
    slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 4),
    bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
    mime text NOT NULL CHECK (mime = 'image/webp'),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 1600),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 1200),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (inspection_id, slot)
);

CREATE FUNCTION inspection_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM inspector WHERE user_id = NEW.inspector_user_id)
       OR NOT EXISTS (SELECT 1 FROM directory_business b WHERE b.id = NEW.business_id
                      AND b.deleted_at IS NULL AND b.owner_user_id <> NEW.inspector_user_id)
       OR (NEW.report_id IS NOT NULL AND NOT EXISTS (
             SELECT 1 FROM business_report r WHERE r.id = NEW.report_id
             AND r.business_id = NEW.business_id))
       OR NEW.status <> 'assigned' THEN
      RAISE EXCEPTION 'inspection_invalid' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
  IF NEW.id <> OLD.id OR NEW.request_id <> OLD.request_id OR NEW.business_id <> OLD.business_id
     OR NEW.report_id IS DISTINCT FROM OLD.report_id
     OR NEW.inspector_user_id <> OLD.inspector_user_id OR NEW.rule <> OLD.rule
     OR NEW.brief <> OLD.brief OR NEW.assigned_by <> OLD.assigned_by
     OR NEW.assigned_at <> OLD.assigned_at
     OR NOT ((OLD.status = 'assigned' AND NEW.status IN ('reported','cancelled'))
             OR (OLD.status = 'reported' AND NEW.status IN ('warned','closed')))
     -- A sent finding stays as it was sent.
     OR (OLD.status = 'reported' AND (NEW.finding IS DISTINCT FROM OLD.finding
         OR NEW.observed IS DISTINCT FROM OLD.observed
         OR NEW.visited_on IS DISTINCT FROM OLD.visited_on
         OR NEW.reported_at IS DISTINCT FROM OLD.reported_at)) THEN
    RAISE EXCEPTION 'inspection_invalid_change' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER inspection_guard BEFORE INSERT OR UPDATE ON inspection
    FOR EACH ROW EXECUTE FUNCTION inspection_guard();

-- Photos are fixed once the finding is sent.
CREATE FUNCTION inspection_image_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parent uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.inspection_id ELSE NEW.inspection_id END;
  state text;
BEGIN
  SELECT status INTO state FROM inspection WHERE id = parent;
  -- The parent row itself going away (never done by the app) takes its photos with it.
  IF TG_OP = 'DELETE' AND state IS NULL THEN RETURN OLD; END IF;
  IF TG_OP = 'UPDATE' AND NEW.inspection_id <> OLD.inspection_id THEN
    RAISE EXCEPTION 'inspection_image_frozen' USING ERRCODE = '23514';
  END IF;
  IF state IS DISTINCT FROM 'assigned' THEN
    RAISE EXCEPTION 'inspection_image_frozen' USING ERRCODE = '23514';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER inspection_image_frozen BEFORE INSERT OR UPDATE OR DELETE ON inspection_image
    FOR EACH ROW EXECUTE FUNCTION inspection_image_frozen();

-- 3.5 Business suspension (columns first: the warning trigger writes them) -----------------------
ALTER TABLE directory_business
    ADD COLUMN suspended_at timestamptz,
    ADD COLUMN suspended_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
    ADD CONSTRAINT directory_business_suspension_record
        CHECK ((suspended_at IS NULL) = (suspended_by IS NULL)),
    -- A suspended business is never pending or published: every public surface already filters
    -- status = 'published', so it is hidden everywhere without touching those queries.
    ADD CONSTRAINT directory_business_suspended_hidden
        CHECK (suspended_at IS NULL OR status IN ('draft','archived'));
CREATE INDEX directory_business_suspended ON directory_business (suspended_at)
    WHERE suspended_at IS NOT NULL;

-- 3.4 Warnings -------------------------------------------------------------------------------------
CREATE TABLE business_warning (
    id uuid PRIMARY KEY,
    request_id uuid NOT NULL UNIQUE,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE RESTRICT,
    -- The owner when the warning was given; mail and the owner's view use it.
    owner_user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    -- 1 to 3: a suspended business takes no further warning, and nothing lifts a suspension yet.
    sequence smallint NOT NULL CHECK (sequence BETWEEN 1 AND 3),
    rule text NOT NULL CHECK (rule IN ('islamic_principles','forbidden_offer','meat_standard',
                                       'false_review','inaccurate_data','other')),
    finding text NOT NULL CHECK (char_length(finding) BETWEEN 10 AND 1000 AND finding = btrim(finding)),
    source text NOT NULL CHECK (source IN ('inspector','administration')),
    inspection_id uuid UNIQUE REFERENCES inspection(id) ON DELETE RESTRICT,
    report_id uuid REFERENCES business_report(id) ON DELETE RESTRICT,
    issued_by text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    issued_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, sequence),
    CHECK ((source = 'inspector') = (inspection_id IS NOT NULL))
);
CREATE INDEX business_warning_owner ON business_warning (owner_user_id, business_id, sequence);
CREATE INDEX business_warning_report ON business_warning (report_id) WHERE report_id IS NOT NULL;
CREATE TABLE business_warning_image (
    warning_id uuid NOT NULL REFERENCES business_warning(id) ON DELETE CASCADE,
    slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 4),
    bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
    mime text NOT NULL CHECK (mime = 'image/webp'),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 1600),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 1200),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (warning_id, slot)
);

-- Warnings and their photos are records of decisions: never changed, never deleted.
CREATE FUNCTION business_warning_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'business_warning_immutable' USING ERRCODE = '23514';
END $$;
CREATE TRIGGER business_warning_immutable BEFORE UPDATE OR DELETE ON business_warning
    FOR EACH ROW EXECUTE FUNCTION business_warning_immutable();
CREATE TRIGGER business_warning_image_immutable BEFORE UPDATE OR DELETE ON business_warning_image
    FOR EACH ROW EXECUTE FUNCTION business_warning_immutable();

-- Takes the business row lock itself, so concurrent warnings serialize even if a caller forgot;
-- the count below then sees the other warning once it is committed.
CREATE FUNCTION business_warning_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target directory_business%ROWTYPE;
BEGIN
  SELECT * INTO target FROM directory_business WHERE id = NEW.business_id FOR UPDATE;
  IF NOT FOUND OR target.deleted_at IS NOT NULL OR target.suspended_at IS NOT NULL
     OR target.owner_user_id <> NEW.owner_user_id
     OR NEW.sequence <> 1 + (SELECT count(*) FROM business_warning WHERE business_id = NEW.business_id)
     OR (NEW.inspection_id IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM inspection i WHERE i.id = NEW.inspection_id
           AND i.business_id = NEW.business_id AND i.status = 'reported' AND i.finding = 'confirmed'))
     OR (NEW.report_id IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM business_report r WHERE r.id = NEW.report_id
           AND r.business_id = NEW.business_id)) THEN
    RAISE EXCEPTION 'business_warning_invalid' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER business_warning_guard BEFORE INSERT ON business_warning
    FOR EACH ROW EXECUTE FUNCTION business_warning_guard();

CREATE TABLE business_suspension (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE RESTRICT,
    warning_id uuid NOT NULL UNIQUE REFERENCES business_warning(id) ON DELETE RESTRICT,
    -- Kept for a future, separately decided lifting of the suspension.
    previous_status text NOT NULL CHECK (previous_status IN ('draft','pending','published','archived')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX business_suspension_business ON business_suspension (business_id);

-- The third warning suspends the business in the same transaction: hidden from every public
-- surface (status draft; archived stays archived), its staged changes dropped.
CREATE FUNCTION business_warning_suspends() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE previous text;
BEGIN
  SELECT status INTO previous FROM directory_business WHERE id = NEW.business_id FOR UPDATE;
  INSERT INTO business_suspension (business_id, warning_id, previous_status)
  VALUES (NEW.business_id, NEW.id, previous);
  UPDATE directory_business SET suspended_at = clock_timestamp(), suspended_by = NEW.issued_by,
      status = CASE WHEN status = 'archived' THEN 'archived' ELSE 'draft' END,
      editorial_revision = NULL, version = version + 1, updated_at = now()
    WHERE id = NEW.business_id;
  RETURN NULL;
END $$;
CREATE TRIGGER business_warning_suspends AFTER INSERT ON business_warning
    FOR EACH ROW WHEN (NEW.sequence = 3) EXECUTE FUNCTION business_warning_suspends();

-- 3.6 Account suspension record ---------------------------------------------------------------------
-- The approval change itself stays the existing one (auth_user.approval, auth_account_audit).
CREATE TABLE account_suspension (
    id uuid PRIMARY KEY,
    request_id uuid NOT NULL UNIQUE,
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    reason text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 1000 AND reason = btrim(reason)),
    suspended_by text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_suspension_user ON account_suspension (user_id, created_at DESC);

-- 3.7 Mail queue ---------------------------------------------------------------------------------------
-- Content is read from the referenced rows at send time; the queue holds no text.
CREATE TABLE moderation_mail (
    id uuid PRIMARY KEY,
    kind text NOT NULL,
    recipient_user_id text REFERENCES auth_user(id) ON DELETE CASCADE,
    warning_id uuid REFERENCES business_warning(id) ON DELETE CASCADE,
    inspection_id uuid REFERENCES inspection(id) ON DELETE CASCADE,
    account_suspension_id uuid REFERENCES account_suspension(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    failures integer NOT NULL DEFAULT 0 CHECK (failures BETWEEN 0 AND 12),
    claim_id uuid,
    accepted_at timestamptz,
    CONSTRAINT moderation_mail_kind_check
        CHECK (kind IN ('warning','business-suspension','account-suspension','inspection-task')),
    -- Relaxed in 0072 for mail to a guest's address.
    CONSTRAINT moderation_mail_recipient_check CHECK (recipient_user_id IS NOT NULL),
    CONSTRAINT moderation_mail_refs_check CHECK (
        (kind IN ('warning','business-suspension')) = (warning_id IS NOT NULL)
        AND (kind = 'inspection-task') = (inspection_id IS NOT NULL)
        AND (kind = 'account-suspension') = (account_suspension_id IS NOT NULL))
);
CREATE INDEX moderation_mail_due ON moderation_mail (next_attempt_at) WHERE accepted_at IS NULL;
CREATE INDEX moderation_mail_recipient ON moderation_mail (recipient_user_id);
CREATE UNIQUE INDEX moderation_mail_once ON moderation_mail
    (kind, COALESCE(warning_id, inspection_id, account_suspension_id));

-- 3.8 Support subject "warning" (the owner's "Piši podršci") -----------------------------------------
ALTER TABLE support_request
  DROP CONSTRAINT support_request_subject_check,
  ADD CONSTRAINT support_request_subject_check
    CHECK (subject IN ('deletion','person','business','review','conversation','help','reel','warning'));

-- 3.9 Erasure: the 0066 body, then the inspector mark, the person's moderation mail and the
-- reporter's name on reports. Warnings, inspections and suspensions are records of decisions about
-- a business and stay; the business itself becomes "Uklonjena djelatnost" through the existing path.
CREATE OR REPLACE FUNCTION erase_account_content(subject_user text, previous_email text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM auth_user WHERE id=subject_user AND erased_at IS NOT NULL) THEN
    RAISE EXCEPTION 'account_erasure_not_authorized' USING ERRCODE='23514';
  END IF;

  DELETE FROM auth_session WHERE "userId"=subject_user;
  DELETE FROM auth_account WHERE "userId"=subject_user;
  DELETE FROM auth_verification WHERE value=subject_user OR lower(identifier)=lower(previous_email);
  DELETE FROM auth_account_preferences WHERE user_id=subject_user;
  DELETE FROM account_approval_email WHERE user_id=subject_user;
  DELETE FROM push_device WHERE user_id=subject_user;
  DELETE FROM push_test_limit WHERE user_id=subject_user;
  DELETE FROM community_rules_acceptance WHERE account_id=subject_user;
  DELETE FROM personal_profile_image WHERE user_id=subject_user;
  DELETE FROM personal_profile_entitlement WHERE user_id=subject_user;
  DELETE FROM personal_profile WHERE user_id=subject_user;
  DELETE FROM people_block WHERE subject_user IN (actor_id,people_block.target_id);
  DELETE FROM message_permission WHERE subject_user IN (owner_id,sender_id);
  DELETE FROM people_connection_event
    WHERE connection_id IN (SELECT id FROM people_connection WHERE subject_user IN (left_user_id,right_user_id));
  DELETE FROM people_connection_command
    WHERE connection_id IN (SELECT id FROM people_connection WHERE subject_user IN (left_user_id,right_user_id));
  DELETE FROM people_connection WHERE subject_user IN (left_user_id,right_user_id);
  DELETE FROM business_favorite_command WHERE user_id=subject_user;
  DELETE FROM business_favorite WHERE user_id=subject_user;
  DELETE FROM directory_saved_search WHERE account_id=subject_user;
  DELETE FROM blog_bookmark WHERE account_id=subject_user;
  DELETE FROM ad_audience_preference WHERE account_id=subject_user;
  DELETE FROM ad_measurement_consent WHERE account_id=subject_user;
  DELETE FROM account_activity WHERE recipient_id=subject_user;
  DELETE FROM support_request WHERE actor_id=subject_user;

  UPDATE message_message SET body='[Poruka obrisana]' WHERE sender_user_id=subject_user;
  DELETE FROM push_delivery WHERE message_id IN (SELECT id FROM message_message WHERE sender_user_id=subject_user);
  DELETE FROM business_review_event
    WHERE review_id IN (SELECT id FROM business_review WHERE author_user_id=subject_user);
  DELETE FROM business_review_command
    WHERE review_id IN (SELECT id FROM business_review WHERE author_user_id=subject_user);
  DELETE FROM business_review WHERE author_user_id=subject_user;

  UPDATE booking_entry SET client_name=NULL,client_email=NULL,client_phone=NULL,women_only=false
    WHERE customer_user_id=subject_user;
  UPDATE rental_booking SET customer_name='Obrisan nalog' WHERE customer_id=subject_user;
  UPDATE stay_booking SET customer_name='Obrisan nalog' WHERE customer_id=subject_user;

  DELETE FROM business_reel_like WHERE user_id=subject_user;
  DELETE FROM business_reel_part
    WHERE reel_id IN (SELECT id FROM business_reel WHERE submitted_by=subject_user);
  DELETE FROM business_reel WHERE submitted_by=subject_user AND wallet_payment_id IS NULL;
  UPDATE business_reel SET title='Uklonjen video',caption='',status='withdrawn',has_poster=false,
    review_reason=NULL WHERE submitted_by=subject_user AND wallet_payment_id IS NOT NULL;

  UPDATE marketing_order SET status='closed',instructions=CASE
    WHEN instructions IS NOT NULL THEN 'Ponuda je zatvorena.' ELSE NULL END
    WHERE account_id=subject_user AND status IN ('requested','quoted');
  DELETE FROM marketing_ad_asset
    WHERE order_id IN (SELECT id FROM marketing_order WHERE account_id=subject_user);

  DELETE FROM directory_business_image_proposal
    WHERE business_id IN (SELECT id FROM directory_business WHERE owner_user_id=subject_user AND deleted_at IS NOT NULL);
  DELETE FROM directory_business_image
    WHERE business_id IN (SELECT id FROM directory_business WHERE owner_user_id=subject_user AND deleted_at IS NOT NULL);
  DELETE FROM directory_business_details
    WHERE business_id IN (SELECT id FROM directory_business WHERE owner_user_id=subject_user AND deleted_at IS NOT NULL);
  DELETE FROM booking_staff
    WHERE business_id IN (SELECT id FROM directory_business WHERE owner_user_id=subject_user AND deleted_at IS NOT NULL);
  UPDATE directory_business SET title='Uklonjena djelatnost',description=NULL,contact_email=NULL,
    contact_phone=NULL,website_url=NULL,address_line=NULL,city=NULL,country_code=NULL,latitude=NULL,
    longitude=NULL,editorial_revision=NULL,is_verified=false,is_featured=false
    WHERE owner_user_id=subject_user AND deleted_at IS NOT NULL;

  DELETE FROM promotion_banner_image
    WHERE order_id IN (SELECT id FROM promotion_order WHERE owner_id=subject_user);

  DELETE FROM moderation_mail WHERE recipient_user_id=subject_user;
  DELETE FROM inspector WHERE user_id=subject_user;
  UPDATE business_report SET reporter_user_id=NULL WHERE reporter_user_id=subject_user;
END $$;
