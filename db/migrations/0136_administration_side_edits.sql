-- The administration edits all of somebody else's business (owner, 2026-12-23): also the marks
-- "Vlasnica je sestra" and "Usluga samo za žene", and the menu. None of the three makes a new
-- version of the listing, so their audit row stands on an unchanged version and status, and says in
-- `reason` what was changed. 'clear-women-only' stays for the rows already written.
--
-- Safe on a live database with rows: both checks only widen.

ALTER TABLE directory_moderation_audit DROP CONSTRAINT directory_moderation_audit_action_check;
ALTER TABLE directory_moderation_audit ADD CONSTRAINT directory_moderation_audit_action_check
    CHECK (action IN ('publish','moderate','owner-update','approve-changes','reject-changes',
                      'clear-women-only','side-update'));
ALTER TABLE directory_moderation_audit DROP CONSTRAINT directory_moderation_audit_version_check;
ALTER TABLE directory_moderation_audit ADD CONSTRAINT directory_moderation_audit_version_check
    CHECK (CASE WHEN action IN ('clear-women-only','side-update')
                THEN next_version = previous_version AND next_status = previous_status
                ELSE next_version = previous_version + 1 END);
