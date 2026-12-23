-- Repairs in the administration that the owner approved on 2026-12-23:
--   * hiding, restoring and deleting somebody else's business stands in Dnevnik odluka and its
--     owner gets a mail ("business-by-administration");
--   * the administration corrects a member's name, and the address while it is not confirmed.
-- For a deleted business `reason` holds the title it had, because the row itself loses it; the
-- erasure of the owner's account clears it (src/server/account-erasure.ts).
--
-- Safe on a live database with rows: every check only widens.

ALTER TABLE directory_moderation_audit
  DROP CONSTRAINT directory_moderation_audit_action_check,
  DROP CONSTRAINT directory_moderation_audit_previous_status_check,
  DROP CONSTRAINT directory_moderation_audit_next_status_check,
  ADD CONSTRAINT directory_moderation_audit_action_check
    CHECK (action IN ('publish','moderate','owner-update','approve-changes','reject-changes',
                      'clear-women-only','side-update','archive','recover','remove')),
  ADD CONSTRAINT directory_moderation_audit_previous_status_check
    CHECK (previous_status IN ('draft','pending','published','archived')),
  ADD CONSTRAINT directory_moderation_audit_next_status_check
    CHECK (next_status IN ('draft','pending','published','archived'));

ALTER TABLE auth_account_audit
  DROP CONSTRAINT auth_account_audit_action_check,
  DROP CONSTRAINT auth_account_audit_next_approval_check,
  ADD CONSTRAINT auth_account_audit_action_check
    CHECK (action IN ('approval','bootstrap-owner','create-administration',
                      'hand-over-administration','correct-name','correct-email')),
  ADD CONSTRAINT auth_account_audit_next_approval_check
    CHECK (next_approval IN ('approved','suspended')
           OR (next_approval='pending' AND action IN ('correct-name','correct-email')));

ALTER TABLE account_notice_mail
  DROP CONSTRAINT account_notice_mail_kind_check,
  DROP CONSTRAINT account_notice_mail_business_kind_version,
  DROP CONSTRAINT account_notice_mail_business_kind_id,
  ADD CONSTRAINT account_notice_mail_kind_check CHECK (kind IN (
    'business-submitted','business-published','business-returned','business-changes-rejected',
    'business-by-administration','verification-result','account-rejected','support-received',
    'support-answered','profile-deleted','password-changed','new-sign-in','new-message',
    'new-review','admin-waiting','reel-decided')),
  ADD CONSTRAINT account_notice_mail_business_kind_version CHECK (
    (kind IN ('business-submitted','business-published','business-returned',
              'business-changes-rejected','business-by-administration'))
    = (business_version IS NOT NULL)),
  ADD CONSTRAINT account_notice_mail_business_kind_id CHECK (
    kind NOT IN ('business-submitted','business-published','business-returned',
                 'business-changes-rejected','business-by-administration')
    OR business_id IS NOT NULL);

DROP INDEX account_notice_mail_business_once;
CREATE UNIQUE INDEX account_notice_mail_business_once
    ON account_notice_mail (kind, business_id, business_version)
    WHERE kind IN ('business-submitted','business-published','business-returned',
                   'business-changes-rejected','business-by-administration');
