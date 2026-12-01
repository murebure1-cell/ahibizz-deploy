-- Reviews that can be checked (the owner's decisions of 2026-11-30, drawn on the board
-- "Opomene, inspekcija i recenzije"; spec docs/OPOMENE-I-RECENZIJE.md section 4).
--
-- Anyone may write a review, also a guest without an account: a name, the day of the visit,
-- stars and a concrete description of at least 40 characters. A guest also gives an e-mail
-- address that is never published; the review is published only after the guest opens the link
-- sent to that address. A receipt or a photo may be added as proof; only the administration sees
-- it, and a review whose proof the administration accepted shows "Uz dokaz". The owner of the
-- business may report a review as false; it stays visible until the administration removes it
-- (with a reason the author is told) or keeps it, and the administration may send an inspector
-- when a review reveals a breach of the rules.
--
-- Safe on a live database with rows: author_user_id loses NOT NULL, new nullable columns without
-- defaults, a CHECK every existing (member) row satisfies, new tables, the moderation mail CHECKs
-- swapped by name, and CREATE OR REPLACE of three functions. Existing reviews keep their text and
-- no visit day: the 40 characters and the visit day are asked only of a new review or a changed
-- text, never by a table CHECK, so an old short review can still be withdrawn or hidden.

-- 4.1 Guest authors, visit day, length -----------------------------------------------------------
ALTER TABLE business_review
    ALTER COLUMN author_user_id DROP NOT NULL,
    ADD COLUMN guest_name text CHECK (guest_name IS NULL OR
        (char_length(guest_name) BETWEEN 3 AND 80 AND guest_name = btrim(guest_name))),
    -- Never published, never shown to the business; kept in lower case.
    ADD COLUMN guest_email text CHECK (guest_email IS NULL OR
        (char_length(guest_email) BETWEEN 6 AND 254 AND guest_email = lower(guest_email))),
    ADD COLUMN guest_confirmed_at timestamptz,
    ADD COLUMN visit_date date,
    ADD CONSTRAINT business_review_author_kind CHECK (
        (author_user_id IS NOT NULL AND guest_name IS NULL AND guest_email IS NULL
         AND guest_confirmed_at IS NULL)
        OR (author_user_id IS NULL AND guest_name IS NOT NULL AND guest_email IS NOT NULL));
CREATE UNIQUE INDEX business_review_guest_once ON business_review (business_id, guest_email)
    WHERE author_user_id IS NULL;
-- The worker deletes unconfirmed guest reviews after seven days.
CREATE INDEX business_review_guest_unconfirmed ON business_review (created_at)
    WHERE author_user_id IS NULL AND guest_confirmed_at IS NULL;

-- The 0012 rules, plus: a new review has at least 40 characters and a visit day; a changed text
-- has at least 40 characters and a visit day; the author (member or guest) never changes; a guest
-- review is confirmed once; the visit day is changed only on a member's own review. A guest who
-- writes with the address of the business's owner is refused like the owner himself.
CREATE OR REPLACE FUNCTION business_review_validate_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.version <> 1 OR NEW.withdrawn OR NEW.hidden OR NEW.guest_confirmed_at IS NOT NULL THEN
            RAISE EXCEPTION 'review_invalid_initial_state' USING ERRCODE = '23514';
        END IF;
        IF char_length(NEW.body) < 40 THEN
            RAISE EXCEPTION 'review_too_short' USING ERRCODE = '23514';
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
            IF char_length(NEW.body) < 40 THEN
                RAISE EXCEPTION 'review_too_short' USING ERRCODE = '23514';
            END IF;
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

-- 4.2 The guest's links: only SHA-256 hashes, apart from the review row so that making a new link
-- never changes the review's version. The confirmation token is made by the mail worker when it
-- sends the e-mail, so no raw token is ever stored.
CREATE TABLE business_review_guest_link (
    review_id uuid PRIMARY KEY REFERENCES business_review(id) ON DELETE CASCADE,
    token_hash text CHECK (token_hash ~ '^[a-f0-9]{64}$'),
    token_expires_at timestamptz,
    upload_hash text CHECK (upload_hash ~ '^[a-f0-9]{64}$'),
    upload_expires_at timestamptz,
    CHECK ((token_hash IS NULL) = (token_expires_at IS NULL)),
    CHECK ((upload_hash IS NULL) = (upload_expires_at IS NULL))
);
CREATE UNIQUE INDEX business_review_guest_token ON business_review_guest_link (token_hash)
    WHERE token_hash IS NOT NULL;
CREATE UNIQUE INDEX business_review_guest_upload ON business_review_guest_link (upload_hash)
    WHERE upload_hash IS NOT NULL;

-- 4.3 Proof: a receipt or a photo, seen by the administration only. "Uz dokaz" is shown when the
-- administration accepted it. The author may replace it until it is decided; a decision is final.
CREATE TABLE business_review_proof (
    review_id uuid PRIMARY KEY REFERENCES business_review(id) ON DELETE CASCADE,
    bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
    mime text NOT NULL CHECK (mime = 'image/webp'),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 1600),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 1200),
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    decision text CHECK (decision IN ('accepted','rejected')),
    decided_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
    decided_at timestamptz,
    CHECK ((decision IS NULL) = (decided_at IS NULL) AND (decision IS NULL) = (decided_by IS NULL))
);
CREATE INDEX business_review_proof_decided_by ON business_review_proof (decided_by)
    WHERE decided_by IS NOT NULL;
CREATE FUNCTION business_review_proof_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.review_id <> OLD.review_id OR (OLD.decision IS NOT NULL AND NEW IS DISTINCT FROM OLD) THEN
        RAISE EXCEPTION 'review_proof_decided' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER business_review_proof_guard BEFORE UPDATE ON business_review_proof
    FOR EACH ROW EXECUTE FUNCTION business_review_proof_guard();

-- 4.4 The owner's report of a review he thinks is false (used from slice 4 on).
CREATE TABLE business_review_report (
    id uuid PRIMARY KEY,
    request_id uuid NOT NULL UNIQUE,
    review_id uuid NOT NULL REFERENCES business_review(id) ON DELETE CASCADE,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE RESTRICT,
    reporter_user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    reason text NOT NULL CHECK (reason IN ('no_such_guest','inaccurate','insult','competitor')),
    explanation text NOT NULL
        CHECK (char_length(explanation) BETWEEN 10 AND 800 AND explanation = btrim(explanation)),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','inspecting','removed','kept')),
    decided_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
    decided_at timestamptz,
    -- For 'removed': the reason the review's author sees. For 'kept': an optional note.
    decision_note text CHECK (char_length(decision_note) BETWEEN 2 AND 500),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((status IN ('removed','kept')) = (decided_at IS NOT NULL AND decided_by IS NOT NULL)),
    CHECK (status <> 'removed' OR decision_note IS NOT NULL)
);
CREATE UNIQUE INDEX business_review_report_active ON business_review_report (review_id)
    WHERE status IN ('open','inspecting');
CREATE INDEX business_review_report_status ON business_review_report (status, created_at, id);
CREATE INDEX business_review_report_review ON business_review_report (review_id);
CREATE INDEX business_review_report_business ON business_review_report (business_id, created_at DESC);
CREATE INDEX business_review_report_reporter ON business_review_report (reporter_user_id);
CREATE TABLE business_review_report_image (
    report_id uuid PRIMARY KEY REFERENCES business_review_report(id) ON DELETE CASCADE,
    bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
    mime text NOT NULL CHECK (mime = 'image/webp'),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 1600),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 1200),
    uploaded_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE inspection
    ADD COLUMN review_report_id uuid REFERENCES business_review_report(id) ON DELETE SET NULL,
    ADD CONSTRAINT inspection_one_source CHECK (report_id IS NULL OR review_report_id IS NULL);
CREATE INDEX inspection_review_report ON inspection (review_report_id)
    WHERE review_report_id IS NOT NULL;

-- The 0071 guard, plus the review report: on insert it is for the same business; afterwards it
-- never changes, except that it becomes NULL when the review (and with it the report) is deleted.
CREATE OR REPLACE FUNCTION inspection_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE detached inspection%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM inspector WHERE user_id = NEW.inspector_user_id)
       OR NOT EXISTS (SELECT 1 FROM directory_business b WHERE b.id = NEW.business_id
                      AND b.deleted_at IS NULL AND b.owner_user_id <> NEW.inspector_user_id)
       OR (NEW.report_id IS NOT NULL AND NOT EXISTS (
             SELECT 1 FROM business_report r WHERE r.id = NEW.report_id
             AND r.business_id = NEW.business_id))
       OR (NEW.review_report_id IS NOT NULL AND NOT EXISTS (
             SELECT 1 FROM business_review_report r WHERE r.id = NEW.review_report_id
             AND r.business_id = NEW.business_id))
       OR NEW.status <> 'assigned' THEN
      RAISE EXCEPTION 'inspection_invalid' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
  -- The reported review was deleted (ON DELETE SET NULL): nothing else may change with it.
  IF OLD.review_report_id IS NOT NULL AND NEW.review_report_id IS NULL THEN
    detached := NEW;
    detached.review_report_id := OLD.review_report_id;
    IF detached IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
  END IF;
  IF NEW.id <> OLD.id OR NEW.request_id <> OLD.request_id OR NEW.business_id <> OLD.business_id
     OR NEW.report_id IS DISTINCT FROM OLD.report_id
     OR NEW.review_report_id IS DISTINCT FROM OLD.review_report_id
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

-- 4.5 Mail about reviews: the guest's confirmation link and the notice that a review was removed.
-- A guest has no account, so these two kinds may go to an address instead.
ALTER TABLE moderation_mail
    ADD COLUMN recipient_email text CHECK (recipient_email IS NULL OR
        (char_length(recipient_email) BETWEEN 6 AND 254 AND recipient_email = lower(recipient_email))),
    ADD COLUMN review_id uuid REFERENCES business_review(id) ON DELETE CASCADE,
    DROP CONSTRAINT moderation_mail_kind_check,
    ADD CONSTRAINT moderation_mail_kind_check CHECK (kind IN
        ('warning','business-suspension','account-suspension','inspection-task',
         'review-confirmation','review-removed')),
    DROP CONSTRAINT moderation_mail_recipient_check,
    ADD CONSTRAINT moderation_mail_recipient_check CHECK (
        (recipient_user_id IS NULL) <> (recipient_email IS NULL)
        AND (recipient_email IS NULL OR kind IN ('review-confirmation','review-removed'))),
    DROP CONSTRAINT moderation_mail_refs_check,
    ADD CONSTRAINT moderation_mail_refs_check CHECK (
        (kind IN ('warning','business-suspension')) = (warning_id IS NOT NULL)
        AND (kind = 'inspection-task') = (inspection_id IS NOT NULL)
        AND (kind = 'account-suspension') = (account_suspension_id IS NOT NULL)
        AND (kind IN ('review-confirmation','review-removed')) = (review_id IS NOT NULL));
CREATE INDEX moderation_mail_review ON moderation_mail (review_id) WHERE review_id IS NOT NULL;
DROP INDEX moderation_mail_once;
-- A review can be removed, restored and removed again: each removal is its own message.
CREATE UNIQUE INDEX moderation_mail_once ON moderation_mail
    (kind, COALESCE(warning_id, inspection_id, account_suspension_id, review_id))
    WHERE kind <> 'review-removed';

-- 4.6 Erasure: the 0071 body, and the person's reports of reviews before his own reviews go.
-- Proof, guest link, reports on his reviews and their mail go with each review (ON DELETE
-- CASCADE); an inspection sent on such a report keeps its finding and loses the link. A guest
-- review belongs to no account: the administration deletes one on request.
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
  DELETE FROM business_review_report WHERE reporter_user_id=subject_user;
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
