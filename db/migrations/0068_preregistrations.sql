-- Pre-registrations brought in by the administration (the owner's decision of 2026-11-29): people
-- who signed up through the earlier form get an account and their business as a draft, before
-- the app opens. These two tables only mark where an account and a business came from and
-- whether the one e-mail about it was sent. The person's name and address stand in auth_user and
-- the business in directory_business, as for everybody else.
--
-- Nothing else of the earlier form is kept: no consent, no declaration of faith, no answer to any
-- question. No package, trial date, verification, Halal badge or "Vodi sestra" mark is set by
-- the import, and nothing here starts the free first year.

-- One row per account the import touched.
CREATE TABLE preregistration_account (
    user_id text PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE,
    imported_at timestamptz NOT NULL DEFAULT now(),
    -- The administrator who ran the import. The mark goes when that account row goes.
    imported_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    -- True when the import made the account; false when it found one with that address and only
    -- attached a business to it (which it does only when that account's address is confirmed).
    -- Only an account the import made is confirmed by setting a password through the recovery
    -- link, and is sent that link when its person registers again.
    account_created boolean NOT NULL,
    -- False holds the e-mail back (a doubtful address) until a later import says otherwise.
    notify boolean NOT NULL,
    -- The identity of the one e-mail, so a repeated delivery is recognisable as the same message.
    notice_id uuid NOT NULL UNIQUE,
    -- The start of the last attempt to send. It also keeps two senders off the same row.
    notice_attempt_at timestamptz,
    notice_failures integer NOT NULL DEFAULT 0 CHECK (notice_failures >= 0),
    notice_sent_at timestamptz
);
-- Who still waits for the e-mail.
CREATE INDEX preregistration_account_waiting ON preregistration_account (imported_at, user_id)
    WHERE notify AND notice_sent_at IS NULL;
-- For the foreign key's ON DELETE SET NULL.
CREATE INDEX preregistration_account_imported_by ON preregistration_account (imported_by)
    WHERE imported_by IS NOT NULL;

-- One row per record of an import file. The source id is the id of the earlier registration: a
-- second run of the same file finds it here and creates nothing. The row stays after the account
-- is erased or the business removed, so a repeated import does not bring either back.
CREATE TABLE preregistration_record (
    source_id uuid PRIMARY KEY,
    user_id text NOT NULL REFERENCES preregistration_account(user_id) ON DELETE CASCADE,
    business_id uuid NOT NULL REFERENCES directory_business(id),
    -- False when the account already kept a business of that name and nothing was created.
    business_created boolean NOT NULL,
    imported_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX preregistration_record_user ON preregistration_record (user_id, imported_at);
CREATE INDEX preregistration_record_business ON preregistration_record (business_id);
