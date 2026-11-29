-- Benefits for sisters. The account is the same for everyone; the switch only shows the options.
-- Absent preference rows keep today's behaviour: switch off, everyone may write.
ALTER TABLE auth_account_preferences
  ADD COLUMN sisters_benefits boolean NOT NULL DEFAULT false,
  ADD COLUMN message_policy text NOT NULL DEFAULT 'everyone'
    CHECK (message_policy IN ('everyone','allowed','nobody'));

-- "Vodi sestra" is the owner's own statement. It is not a verification and no package, promotion
-- or review grants it. A new owner has to state it again.
ALTER TABLE directory_business ADD COLUMN sister_led boolean NOT NULL DEFAULT false;
CREATE FUNCTION directory_sister_led_owner_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.sister_led := false;
  RETURN NEW;
END $$;
CREATE TRIGGER directory_sister_led_owner_changed BEFORE UPDATE OF owner_user_id ON directory_business
  FOR EACH ROW WHEN (NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id)
  EXECUTE FUNCTION directory_sister_led_owner_changed();

-- People who perform services. "woman" is the owner's statement, not a verification.
-- Every person performs every service and all share the one calendar of the business.
-- A person the owner takes off the list is deleted; nothing keeps an unlisted row.
CREATE TABLE booking_staff (
    id uuid PRIMARY KEY,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE RESTRICT,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    title text CHECK (char_length(title) BETWEEN 1 AND 60),
    woman boolean NOT NULL DEFAULT false,
    position integer NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 19),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_staff_business_idx ON booking_staff(business_id, position);

-- The appointment keeps its own copy of who was chosen and whether she was marked as a woman at
-- the time of the request, so a later change of the staff list cannot rewrite the promise.
-- No foreign key: a staff row is deleted when the owner takes the person off the list and when
-- the business content is erased. The entry stays, and the name on it stays with it as part of
-- the appointment record of the guest and the business.
ALTER TABLE booking_entry
  ADD COLUMN staff_id uuid,
  ADD COLUMN staff_name text CHECK (char_length(staff_name) BETWEEN 1 AND 80),
  ADD COLUMN staff_woman boolean,
  ADD COLUMN women_only boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT booking_entry_staff_snapshot_check CHECK (
    (staff_id IS NULL AND staff_name IS NULL AND staff_woman IS NULL)
    OR (staff_id IS NOT NULL AND staff_name IS NOT NULL AND staff_woman IS NOT NULL AND kind<>'block')
  ),
  ADD CONSTRAINT booking_entry_women_only_check
    CHECK (NOT women_only OR (kind='customer' AND staff_id IS NOT NULL AND staff_woman));

-- Who may write to whom in personal messages. A row is either a request without text or a
-- permission; declining or removing deletes the row, so the list is the whole truth.
CREATE TABLE message_permission (
    owner_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    sender_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    status text NOT NULL CHECK (status IN ('requested','allowed')),
    requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (owner_id, sender_id),
    CHECK (owner_id <> sender_id)
);
CREATE INDEX message_permission_owner_order ON message_permission(owner_id, status, updated_at DESC);
-- For the cascade from auth_user and the erasure by sender; the hourly bound on new requests
-- is counted in auth_attempt_limit, not on these rows.
CREATE INDEX message_permission_sender ON message_permission(sender_id);

-- Personal threads only. Under 'allowed' and 'nobody' the answer is the allowed row and nothing
-- else; the two differ only in whether a new request is accepted, which the service decides.
CREATE FUNCTION message_contact_allowed(sender text, recipient text) RETURNS boolean
LANGUAGE sql STABLE AS $$
    SELECT COALESCE((SELECT ap.message_policy FROM auth_account_preferences ap WHERE ap.user_id=recipient),
                    'everyone')='everyone'
      OR EXISTS (SELECT 1 FROM message_permission p
                 WHERE p.owner_id=recipient AND p.sender_id=sender AND p.status='allowed')
$$;

-- Erasure of one business keeps the 0056 behaviour and also removes its staff list. The copy of
-- a chosen person's name on an appointment (booking_entry.staff_name) is not touched.
CREATE OR REPLACE FUNCTION erase_business_content(target uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM directory_business WHERE id=target AND deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'business_erasure_not_authorized' USING ERRCODE='23514';
  END IF;

  DELETE FROM business_reel_part WHERE reel_id IN (SELECT id FROM business_reel WHERE business_id=target);
  DELETE FROM business_reel_like WHERE reel_id IN (SELECT id FROM business_reel WHERE business_id=target);
  UPDATE business_reel SET status='withdrawn',has_poster=false
    WHERE business_id=target AND status IN ('uploading','pending','published','rejected');
  UPDATE business_reel SET has_poster=false WHERE business_id=target AND status IN ('expired','removed');

  DELETE FROM directory_business_image_proposal WHERE business_id=target;
  DELETE FROM directory_business_image WHERE business_id=target;
  DELETE FROM directory_business_details WHERE business_id=target;
  DELETE FROM booking_staff WHERE business_id=target;
  -- The listing's own text, contact and location are cleared by the same UPDATE that removes it;
  -- a removed row is protected by guard_removed_directory_business afterwards.
END $$;

-- Erasure of an account keeps the 0054 behaviour and also removes its message permissions on
-- both sides, the staff list of its removed businesses and the women-only wish on its
-- appointments. As above, the name copied onto an appointment stays.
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
END $$;
