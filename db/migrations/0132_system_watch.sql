-- The server tells the administration itself when something stops working (the owner's request of
-- 2026-12-23: errors, logging and monitoring). Until now a refused e-mail, a stopped job or a held
-- payment left at most a line in the server's log, which nobody reads.
--
-- 1. system_error: one row per fault (where, what), with how many times and when last. It holds the
--    kind of an error only: never a message with values, an address, an account or an IP. Rows go
--    30 days after the fault was last seen (src/server/system-log.ts).
-- 2. The administration's bell, push and e-mail (0110) get two more reasons: 'problem', written by
--    the server's own watch once a day for each fault, and 'payment', for every payment event that
--    was held (0079) and so gave the member nothing yet.
-- 3. A queued e-mail is tried 40 times instead of 12: about a week of an outage instead of 20
--    hours, after which it used to be dropped in silence.
--
-- Safe on a live database with rows: new objects, wider checks; of the rows only the mail that
-- had already given up is touched, so that it stays given up.

CREATE TABLE system_error (
    source text NOT NULL CHECK (source IN ('server','job','web','app')),
    place text NOT NULL CHECK (char_length(place) BETWEEN 1 AND 120),
    cause text NOT NULL CHECK (char_length(cause) BETWEEN 1 AND 240),
    -- The app's or the page's version the fault was last seen in.
    version text CHECK (char_length(version) BETWEEN 1 AND 40),
    seen integer NOT NULL CHECK (seen > 0),
    first_at timestamptz NOT NULL,
    last_at timestamptz NOT NULL,
    PRIMARY KEY (source, place, cause)
);
CREATE INDEX system_error_last ON system_error (last_at);

-- The list of 0130 in full, with 'problem' and 'payment' for the administration.
ALTER TABLE account_activity DROP CONSTRAINT account_activity_action_check;
ALTER TABLE account_activity
  ADD CONSTRAINT account_activity_action_check CHECK (
    (kind='message' AND action='message')
    OR (kind='reel' AND action IN ('published','rejected'))
    OR (kind='service' AND action IN ('request','approve','decline','cancel','complete','reschedule','propose','reminder'))
    OR (kind IN ('rental','stay') AND action IN ('request','approve','decline','cancel','complete'))
    OR (kind='connection' AND action IN ('request','accept'))
    OR (kind='social_post' AND action='waiting')
    OR (kind='offer' AND action='published')
    OR (kind='admin' AND action IN ('business','changes','reel','review','problem','payment'))
    OR (kind='business' AND action IN ('published','returned'))
    OR (kind='job' AND action IN ('applied','answered','declined','hidden'))
    OR (kind='partnership' AND action IN ('request','confirm','hidden'))
    OR (kind='badge' AND action='earned')
    OR (kind='review' AND action IN ('reply','review'))
  );

-- These two are about no business: the check of 0082 with them beside messages and friendships.
ALTER TABLE account_activity DROP CONSTRAINT account_activity_business_check;
ALTER TABLE account_activity
  ADD CONSTRAINT account_activity_business_check CHECK (
    kind IN ('message','connection') OR action IN ('problem','payment') OR business_id IS NOT NULL);

CREATE FUNCTION admin_activity_from_held_payment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM queue_admin_activity('payment', md5('billing-event:' || NEW.id)::uuid, 1, NULL);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Telling about a payment never undoes its processing; it still stands in Upozorenja.
  RAISE WARNING 'The notice of a held payment failed: %', SQLSTATE;
  RETURN NEW;
END;
$$;
CREATE TRIGGER admin_activity_after_held_payment AFTER UPDATE OF status ON billing_webhook_inbox FOR EACH ROW
WHEN (NEW.status='held' AND OLD.status<>'held')
EXECUTE FUNCTION admin_activity_from_held_payment();

ALTER TABLE account_approval_email DROP CONSTRAINT account_approval_email_failures_check,
  ADD CONSTRAINT account_approval_email_failures_check CHECK (failures BETWEEN 0 AND 40);
ALTER TABLE moderation_mail DROP CONSTRAINT moderation_mail_failures_check,
  ADD CONSTRAINT moderation_mail_failures_check CHECK (failures BETWEEN 0 AND 40);
ALTER TABLE account_notice_mail DROP CONSTRAINT account_notice_mail_failures_check,
  ADD CONSTRAINT account_notice_mail_failures_check CHECK (failures BETWEEN 0 AND 40);
ALTER TABLE billing_notice_mail DROP CONSTRAINT billing_notice_mail_failures_check,
  ADD CONSTRAINT billing_notice_mail_failures_check CHECK (failures BETWEEN 0 AND 40);
ALTER TABLE promotion_notice_mail DROP CONSTRAINT promotion_notice_mail_failures_check,
  ADD CONSTRAINT promotion_notice_mail_failures_check CHECK (failures BETWEEN 0 AND 40);
DROP INDEX account_approval_email_due_idx;
CREATE INDEX account_approval_email_due_idx ON account_approval_email (next_attempt_at)
    WHERE accepted_at IS NULL;
-- These two queues know only by the number that they gave up (the others set skipped_at): with
-- the new limit, mail refused weeks ago would go out now.
UPDATE account_approval_email SET failures = 40 WHERE accepted_at IS NULL AND failures = 12;
UPDATE moderation_mail SET failures = 40 WHERE accepted_at IS NULL AND failures = 12;
