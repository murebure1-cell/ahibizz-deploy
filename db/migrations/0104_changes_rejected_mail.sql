-- "Izmjene nisu prihvaćene" (the owner's decision of 2026-12-16): when the administration rejects
-- the changes a business owner sent for a published business ("Odbij izmjene"), the owner gets a
-- mail with the administration's reason and a link to Moje djelatnosti. A new kind on the notice
-- queue of 0077; the reason is read at send time from directory_moderation_audit, like the other
-- business notices. The business_version is the version the rejection wrote.
--
-- Safe on a live database with rows: the three checks and the once-index of 0077 that name the
-- business kinds are replaced by the same rules with the new kind added. The 0077 checks have no
-- name of their own, so they are found by their text.

DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'account_notice_mail'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%business-returned%'
  LOOP
    EXECUTE format('ALTER TABLE account_notice_mail DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE account_notice_mail
  ADD CONSTRAINT account_notice_mail_kind_check CHECK (kind IN (
    'business-submitted','business-published','business-returned','business-changes-rejected',
    'verification-result','account-rejected','support-received','profile-deleted',
    'password-changed','new-sign-in','new-message','new-review')),
  ADD CONSTRAINT account_notice_mail_business_kind_version CHECK (
    (kind IN ('business-submitted','business-published','business-returned','business-changes-rejected'))
    = (business_version IS NOT NULL)),
  ADD CONSTRAINT account_notice_mail_business_kind_id CHECK (
    kind NOT IN ('business-submitted','business-published','business-returned','business-changes-rejected')
    OR business_id IS NOT NULL);

-- Each decision is told once.
DROP INDEX account_notice_mail_business_once;
CREATE UNIQUE INDEX account_notice_mail_business_once ON account_notice_mail (kind, business_id, business_version)
    WHERE kind IN ('business-submitted','business-published','business-returned','business-changes-rejected');
