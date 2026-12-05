-- Pre-registrations, the owner's decisions of 2026-12-03 (the import of migration 0068 has not
-- been run on the live database yet):
--
-- 1. The administration reviewed the list, so the import approves the account and publishes the
--    business. While the app is closed only the administration sees a published business (the
--    interfaces refuse everyone else, src/server/closed-api.ts); at the opening they are public
--    with everything else.
-- 2. The person gets in by setting a password through "Zaboravljena lozinka".
-- 3. Basic with its free first 12 months starts on the day the person first gets access, not on
--    the day of the import.
--
-- Nothing here charges anybody, and no package, verification or Halal badge is granted.

-- When the import approved the account (null: it was approved before, or by an earlier import
-- that did not approve), and when its person first got access with the app open: the first
-- password set, or the first sign-in after the opening. The free year is counted from that day.
ALTER TABLE preregistration_account
    ADD COLUMN approved_at timestamptz,
    ADD COLUMN first_access_at timestamptz;

-- Whether the import published the business, by the administration's decision on the list. The
-- decision itself stands in directory_moderation_audit, as for every published business.
ALTER TABLE preregistration_record
    ADD COLUMN published boolean NOT NULL DEFAULT false;

-- The free months at the start of a package (lib/packages.ts: Basic, 12 months). One row per
-- account, written once and never moved: the first day and the last free day's end. It records
-- a term, not a payment: nothing is charged before or after it.
CREATE TABLE account_free_period (
    user_id text PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE,
    package text NOT NULL CHECK (package IN ('basic','startup','business')),
    started_at timestamptz NOT NULL,
    free_until timestamptz NOT NULL,
    -- Why it started: the first access of a pre-registered person.
    source text NOT NULL CHECK (source IN ('preregistration')),
    CHECK (free_until > started_at)
);
