-- Notifications about one's work reach everyone (the owner's request of 2026-12-18: "moraš ostaviti
-- automatski da su im svima notifikacije sad upaljene dok ne završimo aplikaciju").
--
-- 1. Every existing account gets every work notification back on: messages, bookings, Reels,
--    friends, offers (push) and messages, reviews (e-mail). New accounts already start with all of
--    them on. Marketing choices are not touched.
-- 2. The administration (role owner, founder, the administration account) is told in the bell and
--    by e-mail when something waits for it: a business sent for review, changes to a published
--    business, a Reel to review, a new review.
-- 3. A business owner is told in the bell when the business is published or returned (the e-mail
--    already went); whoever sent a Reel also gets an e-mail when it is published or returned.
--
-- Safe on a live database with rows: the preference update only sets choices to true; the activity
-- and notice checks are replaced by the same rules with the new kinds added.

UPDATE auth_account_preferences SET
    push_messages = true, push_bookings = true, push_reels = true, push_connections = true,
    push_offers = true, email_messages = true, email_reviews = true;

ALTER TABLE account_activity
  DROP CONSTRAINT account_activity_kind_check,
  DROP CONSTRAINT account_activity_action_check;
-- The business check of 0048 has no name of its own, so it is found by its text.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'account_activity'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%business_id IS NOT NULL%'
  LOOP
    EXECUTE format('ALTER TABLE account_activity DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE account_activity
  ADD CONSTRAINT account_activity_kind_check CHECK (kind IN
    ('message','service','rental','stay','reel','connection','social_post','offer','admin','business')),
  ADD CONSTRAINT account_activity_action_check CHECK (
    (kind='message' AND action='message')
    OR (kind='reel' AND action IN ('published','rejected'))
    OR (kind IN ('service','rental','stay') AND action IN ('request','approve','decline','cancel','complete'))
    OR (kind='connection' AND action IN ('request','accept'))
    OR (kind='social_post' AND action='waiting')
    OR (kind='offer' AND action='published')
    OR (kind='admin' AND action IN ('business','changes','reel','review'))
    OR (kind='business' AND action IN ('published','returned'))
  ),
  ADD CONSTRAINT account_activity_business_check CHECK (kind='message' OR business_id IS NOT NULL);

-- Every member of the administration gets one bell row per waiting thing.
CREATE FUNCTION queue_admin_activity(p_action text, p_subject uuid, p_version integer, p_business uuid)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id)
  SELECT u.id,'admin',p_subject,p_version,p_action,p_business FROM auth_user u
  WHERE (u.role='owner' OR u.founder OR u.account_kind='administration')
    AND u.approval='approved' AND u.erased_at IS NULL
  ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING;
$$;

CREATE FUNCTION account_activity_from_business() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status='pending' AND OLD.status IS DISTINCT FROM 'pending' THEN
    PERFORM queue_admin_activity('business', NEW.id, NEW.version, NEW.id);
  ELSIF NEW.editorial_revision IS NOT NULL AND OLD.editorial_revision IS NULL THEN
    PERFORM queue_admin_activity('changes', NEW.id, NEW.version, NEW.id);
  END IF;
  IF OLD.status='pending' AND NEW.status IN ('published','draft') THEN
    INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,owner_side)
    VALUES (NEW.owner_user_id,'business',NEW.id,NEW.version,
            CASE WHEN NEW.status='published' THEN 'published' ELSE 'returned' END,NEW.id,true)
    ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER activity_after_business AFTER UPDATE OF status, editorial_revision ON directory_business
FOR EACH ROW EXECUTE FUNCTION account_activity_from_business();

CREATE FUNCTION admin_activity_from_reel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM queue_admin_activity('reel', NEW.id, 1, NEW.business_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER admin_activity_after_reel AFTER UPDATE OF status ON business_reel FOR EACH ROW
WHEN (OLD.status='uploading' AND NEW.status='pending')
EXECUTE FUNCTION admin_activity_from_reel();

CREATE FUNCTION admin_activity_from_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM queue_admin_activity('review', NEW.id, 1, NEW.business_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER admin_activity_after_review AFTER INSERT ON business_review
FOR EACH ROW EXECUTE FUNCTION admin_activity_from_review();

-- E-mail for the administration's rows and for a Reel decision, on the notice queue of 0077.
ALTER TABLE account_notice_mail
  ADD COLUMN activity_id uuid REFERENCES account_activity(id) ON DELETE CASCADE,
  DROP CONSTRAINT account_notice_mail_kind_check,
  ADD CONSTRAINT account_notice_mail_kind_check CHECK (kind IN (
    'business-submitted','business-published','business-returned','business-changes-rejected',
    'verification-result','account-rejected','support-received','profile-deleted',
    'password-changed','new-sign-in','new-message','new-review','admin-waiting','reel-decided')),
  ADD CONSTRAINT account_notice_mail_activity_check CHECK (
    (kind IN ('admin-waiting','reel-decided')) = (activity_id IS NOT NULL));
CREATE UNIQUE INDEX account_notice_mail_activity_once ON account_notice_mail (activity_id)
    WHERE activity_id IS NOT NULL;

CREATE FUNCTION notice_mail_from_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO account_notice_mail(id,kind,recipient_user_id,activity_id)
  VALUES (gen_random_uuid(), CASE WHEN NEW.kind='admin' THEN 'admin-waiting' ELSE 'reel-decided' END,
          NEW.recipient_id, NEW.id)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER notice_mail_after_activity AFTER INSERT ON account_activity FOR EACH ROW
WHEN (NEW.kind IN ('admin','reel'))
EXECUTE FUNCTION notice_mail_from_activity();
