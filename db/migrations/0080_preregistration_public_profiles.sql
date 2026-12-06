-- The owner's decision of 2026-12-06, the day the app opened: pre-registered people are shown
-- in "Ljudi" at once, without waiting for their first entry, so members can find them and add
-- them as friends. Each gets a personal profile that is public; anyone hides it again under
-- Nalog → Vidljivost.
--
-- Only where no profile row exists: a person who already chose (also "Skriven") keeps the
-- choice. Erased accounts and the administration's own account are left out. New accounts get
-- the same at their first entry (src/server/people-first-profile.ts).
--
-- Nothing here grants a package, a verification or a Halal badge, and no mail is sent.
INSERT INTO personal_profile (user_id, is_public, version)
SELECT a.user_id, true, 1
  FROM preregistration_account a
  JOIN auth_user u ON u.id = a.user_id
 WHERE u.erased_at IS NULL AND u.role = 'member'
ON CONFLICT (user_id) DO NOTHING;
