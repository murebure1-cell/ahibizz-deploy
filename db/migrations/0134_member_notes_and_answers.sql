-- The administration as the owner approved it on 2026-12-23 (boards "Kartica člana", "Prijave").
--
-- 1. admin_member_note: what the administration wrote down about a member, and the day it wants to
--    be reminded of it. Read only by the administration; it goes with the member's account.
-- 2. support_request.answer: the administration's answer to a question sent through Pomoć. The
--    member gets it by e-mail and among her notifications (kind 'support'). Until now a question
--    could only be closed; the answer went out of the administrator's own mail program.
--
-- Safe on a live database with rows: a new table, a new empty column and wider checks.

CREATE TABLE admin_member_note (
    id uuid PRIMARY KEY,
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    author_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000 AND body = btrim(body)),
    remind_on date,
    done_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (done_at IS NULL OR remind_on IS NOT NULL)
);
CREATE INDEX admin_member_note_history ON admin_member_note (user_id, created_at DESC);
CREATE INDEX admin_member_note_due ON admin_member_note (remind_on)
    WHERE remind_on IS NOT NULL AND done_at IS NULL;

-- An erased account keeps its row (0051), so ON DELETE CASCADE never runs for it. A trigger of its
-- own, as in 0112, not a line in erase_account_content(), which later work replaces whole.
CREATE FUNCTION erase_notes_of_erased_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM admin_member_note WHERE user_id=NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER erase_notes_of_erased_account AFTER UPDATE OF erased_at ON auth_user
    FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL)
    EXECUTE FUNCTION erase_notes_of_erased_account();

-- resolved_at and resolved_by say when and who; only a question is answered in words.
ALTER TABLE support_request
  ADD COLUMN answer text,
  ADD CONSTRAINT support_request_answer_check CHECK (answer IS NULL OR (
    subject='help' AND resolved_at IS NOT NULL
    AND char_length(answer) BETWEEN 1 AND 2000 AND answer = btrim(answer)));

-- The lists of 0119 and 0132 in full, with 'support' beside them; it is about no business.
ALTER TABLE account_activity
  DROP CONSTRAINT account_activity_kind_check,
  DROP CONSTRAINT account_activity_action_check,
  DROP CONSTRAINT account_activity_business_check;
ALTER TABLE account_activity
  ADD CONSTRAINT account_activity_kind_check CHECK (kind IN
    ('message','service','rental','stay','reel','connection','social_post','offer','admin','business','job',
     'partnership','badge','review','support')),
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
    OR (kind='support' AND action='reply')
  ),
  ADD CONSTRAINT account_activity_business_check CHECK (
    kind IN ('message','connection','support') OR action IN ('problem','payment')
    OR business_id IS NOT NULL);

-- The check of 0077 that ties a mail to its request has no name of its own: found by its text.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'account_notice_mail'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%support_request_id%'
  LOOP
    EXECUTE format('ALTER TABLE account_notice_mail DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE account_notice_mail
  DROP CONSTRAINT account_notice_mail_kind_check,
  ADD CONSTRAINT account_notice_mail_kind_check CHECK (kind IN (
    'business-submitted','business-published','business-returned','business-changes-rejected',
    'verification-result','account-rejected','support-received','support-answered',
    'profile-deleted','password-changed','new-sign-in','new-message','new-review',
    'admin-waiting','reel-decided')),
  ADD CONSTRAINT account_notice_mail_support_check CHECK (
    (kind IN ('support-received','support-answered')) = (support_request_id IS NOT NULL));
CREATE UNIQUE INDEX account_notice_mail_answer_once ON account_notice_mail (support_request_id)
    WHERE kind = 'support-answered';
