-- The database objects of the rejected redesign v5 (migrations 0092, 0095-0099), which no code
-- uses since 2026-12-15 (owner's decision of 2026-12-15: "Obriši ih"). A table goes only while it
-- holds no rows, so nothing a person wrote is lost; a table with rows stays, with every function,
-- trigger and constraint that serves it, and the release goes on. Before a table goes, the shared
-- objects v5 changed for it are put back as they were before v5. The columns of 0093
-- (gallery_order), 0094 (max_guests, adults, children) and 0095 (stay_booking.cancel_days,
-- cancel_note) stay: they are part of existing tables, carry defaults or NULLs, and cost nothing.
-- Names resolve through the search path, as every other migration's do.
CREATE OR REPLACE FUNCTION pg_temp.v5_empty(tables text[]) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
    name text;
    filled boolean;
BEGIN
    FOREACH name IN ARRAY tables LOOP
        IF to_regclass(quote_ident(name)) IS NULL THEN RETURN false; END IF;
        EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I)', name) INTO filled;
        IF filled THEN
            RAISE NOTICE 'v5 table % has rows; kept with its group', name;
            RETURN false;
        END IF;
    END LOOP;
    RETURN true;
END $$;

DO $do$
BEGIN
    -- 0092 Sačuvano: both erasure functions go back to their bodies before v5, the account's
    -- from 0077 and the business's from 0066 (the only change 0092 made was the saved_list lines).
    IF pg_temp.v5_empty(ARRAY['saved_list_item', 'saved_list']) THEN
        EXECUTE $fn$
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
        $fn$;
        EXECUTE $fn$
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
        $fn$;
        DROP TABLE saved_list_item, saved_list;
        DROP FUNCTION saved_list_limit();
    END IF;

    -- 0095 house rules: its own trigger on directory_business goes with the table.
    IF pg_temp.v5_empty(ARRAY['stay_rules']) THEN
        DROP TRIGGER erase_stay_rules_of_removed_business ON directory_business;
        DROP FUNCTION erase_stay_rules_of_removed_business();
        DROP TABLE stay_rules;
    END IF;

    -- 0096 pictures in messages: its triggers on message_message go, and the text of a message is
    -- again required, as 0009 had it. Kept while any message has no text, which 0009 refuses.
    IF pg_temp.v5_empty(ARRAY['message_image'])
        AND NOT EXISTS (SELECT 1 FROM message_message WHERE char_length(body) < 1) THEN
        DROP TRIGGER message_text_or_image_guard ON message_message;
        DROP TRIGGER message_image_follow_erasure ON message_message;
        DROP FUNCTION message_text_or_image_guard();
        DROP FUNCTION message_image_follow_erasure();
        DROP TABLE message_image;
        DROP FUNCTION message_image_insert_guard();
        DROP FUNCTION message_image_immutable();
        DROP FUNCTION message_image_attach_guard();
        ALTER TABLE message_message
            DROP CONSTRAINT message_message_body_check,
            ADD CONSTRAINT message_message_body_check
                CHECK (char_length(body) BETWEEN 1 AND 2000 AND octet_length(body)<=8000);
    END IF;

    -- 0097 announcements in the app.
    IF pg_temp.v5_empty(ARRAY['app_news_seen', 'app_news_translation', 'app_news']) THEN
        DROP TABLE app_news_seen, app_news_translation, app_news;
    END IF;

    -- 0098 and 0099 the record of opened reported conversations, with its two guards.
    IF pg_temp.v5_empty(ARRAY['reported_conversation_view']) THEN
        DROP TABLE reported_conversation_view;
        DROP FUNCTION reported_conversation_view_guard();
        DROP FUNCTION reported_conversation_view_immutable();
    END IF;
END;
$do$;
DROP FUNCTION pg_temp.v5_empty(text[]);
