-- AHI Investment, first phase (the owner's decision of 2026-11-29): applications of people who
-- would like to invest. A row is a statement of interest that the administration reads and
-- answers by hand. It is not a contract, holds no money and no document, and gives no right to
-- anything. Nothing in the app pays in or out through it.
--
-- An application belongs to no account: anyone may send one, signed in or not, and it is found
-- by its e-mail address. Erasing an account therefore does not touch this table; the
-- administration deletes an application on request, and the row is then gone for good.
CREATE TABLE investor_application (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
    -- Kept in lower case, so a later application from the same address is recognised.
    email text NOT NULL CHECK (char_length(email) BETWEEN 6 AND 254 AND email = lower(email)),
    phone text NOT NULL CHECK (char_length(phone) BETWEEN 6 AND 30),
    town text NOT NULL CHECK (char_length(town) BETWEEN 2 AND 80),
    amount_range text NOT NULL
        CHECK (amount_range IN ('up_to_10k','10k_to_50k','over_50k','undecided')),
    -- One or more of the seven models. The service writes each at most once.
    models text[] NOT NULL CHECK (
        cardinality(models) BETWEEN 1 AND 7
        AND models <@ ARRAY['mudaraba','musaraka','musaraka_mutenakisa','murabaha','idzara',
                            'kard_hasen','istisna']::text[]
    ),
    -- When the person agreed to be contacted about this application.
    consent_at timestamptz NOT NULL,
    status text NOT NULL DEFAULT 'new'
        CHECK (status IN ('new','contacted','accepted','declined')),
    admin_note text NOT NULL DEFAULT '' CHECK (char_length(admin_note) <= 1000),
    updated_at timestamptz,
    -- The administrator who last changed the status or the note. The mark goes when that
    -- account row goes; the application stays.
    updated_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    CHECK (updated_by IS NULL OR updated_at IS NOT NULL)
);

-- The administration's list: one state at a time, the oldest waiting first.
CREATE INDEX investor_application_status_created ON investor_application (status, created_at, id);
-- A repeated send from the same address, and finding an application to delete on request.
CREATE INDEX investor_application_email_created ON investor_application (email, created_at DESC);
-- For the foreign key's ON DELETE SET NULL.
CREATE INDEX investor_application_updated_by ON investor_application (updated_by)
    WHERE updated_by IS NOT NULL;
