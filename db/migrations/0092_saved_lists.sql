-- Sačuvano: the account's own lists, as Airbnb's wish lists (the owner's decision of 2026-12-11).
-- A list is private: only its account reads or changes it, and nothing here is shared or public.
-- A business is in at most one list of an account, and only while it is saved (business_favorite);
-- the server keeps that rule, this schema keeps the ownership and the technical limits.
CREATE TABLE saved_list (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (
        name = btrim(name) AND char_length(name) BETWEEN 1 AND 50 AND name !~ '[[:cntrl:]]'
    ),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, account_id)
);
CREATE INDEX saved_list_account_idx ON saved_list(account_id, created_at);

-- The item carries the account too, so one business is in one list per account, and the pair
-- (list, account) must name a list of that same account.
CREATE TABLE saved_list_item (
    list_id uuid NOT NULL,
    account_id text NOT NULL,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, business_id),
    FOREIGN KEY (list_id, account_id) REFERENCES saved_list(id, account_id) ON DELETE CASCADE
);
CREATE INDEX saved_list_item_list_idx ON saved_list_item(list_id, created_at);
CREATE INDEX saved_list_item_business_idx ON saved_list_item(business_id);

-- The technical limit against filling the database, the same for every membership: 50 lists an
-- account and 200 businesses a list. The server checks it first under the account's lock and
-- answers SAVED_LIST_LIMIT; this guard holds even if it did not.
CREATE FUNCTION saved_list_limit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'saved_list' THEN
    IF (SELECT count(*) FROM saved_list WHERE account_id=NEW.account_id) >= 50 THEN
      RAISE EXCEPTION 'saved_list_limit' USING ERRCODE='23514';
    END IF;
  ELSIF TG_OP = 'INSERT' OR NEW.list_id IS DISTINCT FROM OLD.list_id THEN
    IF (SELECT count(*) FROM saved_list_item WHERE list_id=NEW.list_id) >= 200 THEN
      RAISE EXCEPTION 'saved_list_item_limit' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER saved_list_limit_guard BEFORE INSERT ON saved_list
    FOR EACH ROW EXECUTE FUNCTION saved_list_limit();
CREATE TRIGGER saved_list_item_limit_guard BEFORE INSERT OR UPDATE OF list_id ON saved_list_item
    FOR EACH ROW EXECUTE FUNCTION saved_list_limit();

-- Erasure: the 0077 body, and the account's lists with their items.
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
  DELETE FROM saved_list_item WHERE account_id=subject_user;
  DELETE FROM saved_list WHERE account_id=subject_user;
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

-- Removing a business for good: the 0066 body, and its items in every account's lists.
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
  DELETE FROM saved_list_item WHERE business_id=target;
  -- The listing's own text, contact and location are cleared by the same UPDATE that removes it;
  -- a removed row is protected by guard_removed_directory_business afterwards.
END $$;
