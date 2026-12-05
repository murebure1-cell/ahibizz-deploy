-- Notices to a member about her own account and businesses (the pre-opening audit of 2026-12-03,
-- drawn on the Mail boards): a business sent for review, published or returned, a verification
-- decision, a rejected registration, a support request received, a deleted profile, a changed
-- password, a sign-in from a new device, a new message and a new review.
--
-- The queue holds references and no text, like moderation_mail (0071): the worker reads the
-- content at send time from the rows referenced. Only "profile-deleted" goes to a stored address,
-- because the account it belonged to no longer has one; the address is cleared once the row is
-- closed. "device_label" is the short "Windows · Edge" the sessions screen already shows, never
-- an IP address or a full user agent.
--
-- Safe on a live database with rows: new tables, two boolean columns with a default on
-- auth_account_preferences, and CREATE OR REPLACE of erase_account_content.

CREATE TABLE account_notice_mail (
    id uuid PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN (
        'business-submitted','business-published','business-returned','verification-result',
        'account-rejected','support-received','profile-deleted','password-changed','new-sign-in',
        'new-message','new-review')),
    recipient_user_id text REFERENCES auth_user(id) ON DELETE CASCADE,
    recipient_email text CHECK (recipient_email IS NULL OR
        (char_length(recipient_email) BETWEEN 3 AND 254 AND recipient_email = lower(recipient_email))),
    business_id uuid REFERENCES directory_business(id) ON DELETE CASCADE,
    -- The business version the change wrote, so a second submission is its own message.
    business_version integer CHECK (business_version IS NULL OR business_version > 0),
    verification_kind text CHECK (verification_kind IS NULL OR verification_kind IN ('person','business')),
    verification_version integer CHECK (verification_version IS NULL OR verification_version > 0),
    account_audit_id uuid REFERENCES auth_account_audit(id) ON DELETE CASCADE,
    support_request_id uuid REFERENCES support_request(id) ON DELETE CASCADE,
    erasure_request_id uuid REFERENCES account_erasure_receipt(request_id) ON DELETE CASCADE,
    thread_id uuid REFERENCES message_thread(id) ON DELETE CASCADE,
    -- The message that started this unread streak.
    message_sequence integer CHECK (message_sequence IS NULL OR message_sequence > 0),
    review_id uuid REFERENCES business_review(id) ON DELETE CASCADE,
    device_label text CHECK (device_label IS NULL OR char_length(device_label) BETWEEN 1 AND 80),
    created_at timestamptz NOT NULL DEFAULT now(),
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    failures integer NOT NULL DEFAULT 0 CHECK (failures BETWEEN 0 AND 12),
    claim_id uuid,
    accepted_at timestamptz,
    skipped_at timestamptz,
    CHECK (accepted_at IS NULL OR skipped_at IS NULL),
    -- Every notice goes to an account, except the one that tells a person her profile is gone.
    CHECK ((kind = 'profile-deleted') = (recipient_user_id IS NULL)),
    CHECK (recipient_email IS NULL OR kind = 'profile-deleted'),
    CHECK ((kind IN ('business-submitted','business-published','business-returned'))
           = (business_version IS NOT NULL)),
    CHECK (kind NOT IN ('business-submitted','business-published','business-returned')
           OR business_id IS NOT NULL),
    CHECK ((kind = 'verification-result')
           = (verification_kind IS NOT NULL AND verification_version IS NOT NULL)),
    CHECK (kind <> 'verification-result' OR (verification_kind = 'business') = (business_id IS NOT NULL)),
    CHECK ((kind = 'account-rejected') = (account_audit_id IS NOT NULL)),
    CHECK ((kind = 'support-received') = (support_request_id IS NOT NULL)),
    CHECK ((kind = 'profile-deleted') = (erasure_request_id IS NOT NULL)),
    CHECK ((kind = 'new-message') = (thread_id IS NOT NULL AND message_sequence IS NOT NULL)),
    CHECK ((kind = 'new-review') = (review_id IS NOT NULL)),
    CHECK (device_label IS NULL OR kind IN ('password-changed','new-sign-in'))
);
CREATE INDEX account_notice_mail_due ON account_notice_mail (next_attempt_at)
    WHERE accepted_at IS NULL AND skipped_at IS NULL;
CREATE INDEX account_notice_mail_recipient ON account_notice_mail (recipient_user_id)
    WHERE recipient_user_id IS NOT NULL;
CREATE INDEX account_notice_mail_business ON account_notice_mail (business_id)
    WHERE business_id IS NOT NULL;
CREATE INDEX account_notice_mail_review ON account_notice_mail (review_id) WHERE review_id IS NOT NULL;
CREATE INDEX account_notice_mail_support ON account_notice_mail (support_request_id)
    WHERE support_request_id IS NOT NULL;
CREATE INDEX account_notice_mail_audit ON account_notice_mail (account_audit_id)
    WHERE account_audit_id IS NOT NULL;
CREATE INDEX account_notice_mail_erasure ON account_notice_mail (erasure_request_id)
    WHERE erasure_request_id IS NOT NULL;
CREATE INDEX account_notice_mail_thread ON account_notice_mail (thread_id, recipient_user_id, accepted_at)
    WHERE thread_id IS NOT NULL;
-- Each decision is told once.
CREATE UNIQUE INDEX account_notice_mail_business_once ON account_notice_mail (kind, business_id, business_version)
    WHERE kind IN ('business-submitted','business-published','business-returned');
CREATE UNIQUE INDEX account_notice_mail_verification_once ON account_notice_mail
    (verification_kind, COALESCE(business_id::text, recipient_user_id), verification_version)
    WHERE kind = 'verification-result';
CREATE UNIQUE INDEX account_notice_mail_rejected_once ON account_notice_mail (account_audit_id)
    WHERE kind = 'account-rejected';
CREATE UNIQUE INDEX account_notice_mail_support_once ON account_notice_mail (support_request_id)
    WHERE kind = 'support-received';
CREATE UNIQUE INDEX account_notice_mail_erasure_once ON account_notice_mail (erasure_request_id)
    WHERE kind = 'profile-deleted';
CREATE UNIQUE INDEX account_notice_mail_review_once ON account_notice_mail (review_id)
    WHERE kind = 'new-review';
-- At most one waiting "new message" per person and conversation: a busy chat makes one mail.
CREATE UNIQUE INDEX account_notice_mail_message_waiting ON account_notice_mail (recipient_user_id, thread_id)
    WHERE kind = 'new-message' AND accepted_at IS NULL AND skipped_at IS NULL;

-- The devices an account has signed in from, to tell a new one. The key is a SHA-256 of the
-- account, the device and the browser name; nothing here identifies a place or an address.
CREATE TABLE account_known_device (
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    device_key text NOT NULL CHECK (device_key ~ '^[a-f0-9]{64}$'),
    first_seen timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, device_key)
);

-- The e-mail switches for messages and reviews in "Obavijesti". Account, security and status
-- notices have no switch, like the existing "Nalog i sigurnost" row.
ALTER TABLE auth_account_preferences
    ADD COLUMN email_messages boolean NOT NULL DEFAULT true,
    ADD COLUMN email_reviews boolean NOT NULL DEFAULT true;

-- Erasure: the 0072 body, then the person's notices and known devices. The notice that tells her
-- the profile is gone is made after this, without a reference to the account.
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

  DELETE FROM account_notice_mail WHERE recipient_user_id=subject_user;
  DELETE FROM account_known_device WHERE user_id=subject_user;
END $$;
