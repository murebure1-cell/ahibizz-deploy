-- New in-app home (owner decisions 2026-12-01): two new main categories, one renamed main
-- category, the owner's "Usluga samo za žene" statement and a home banner set only by the
-- administration.

-- Main categories. Fixed ids so every database gets the same rows. A slug that is already taken
-- skips its insert; the release check confirms both rows exist afterwards.
INSERT INTO directory_category(id,name,slug) VALUES
    ('2db05320-d43a-442b-bde9-c8731f79cd7e','Auto-moto servisi','auto-moto-servisi'),
    ('307a521e-4480-42f9-ae1d-13863e472b1f','Mesnice','mesnice')
    ON CONFLICT (slug) DO NOTHING;
-- Only the name changes. The slug ljepota-i-zdravlje stays, so its subcategory slugs still
-- follow the parent slug and nothing that looks it up by slug breaks.
UPDATE directory_category SET name='Zdravlje i ljepota'
 WHERE parent_id IS NULL AND name='Ljepota i Zdravlje';

-- "Usluga samo za žene / žensko osoblje" is the owner's own statement. It is not a verification
-- and no package, promotion or review grants it. Only the owner switches it on; the
-- administration may only clear it. A new owner has to state it again, like "Vodi sestra".
ALTER TABLE directory_business ADD COLUMN women_only_service boolean NOT NULL DEFAULT false;
-- Same function as 0066 (its trigger fires on a change of owner_user_id), now resetting both.
CREATE OR REPLACE FUNCTION directory_sister_led_owner_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.sister_led := false;
  NEW.women_only_service := false;
  RETURN NEW;
END $$;

-- An administration clear of the statement is recorded. It does not change the listing's
-- version, so that one action records an unchanged version; every other action still moves
-- the version by exactly one.
ALTER TABLE directory_moderation_audit DROP CONSTRAINT directory_moderation_audit_action_check;
ALTER TABLE directory_moderation_audit ADD CONSTRAINT directory_moderation_audit_action_check
    CHECK (action IN ('publish','moderate','owner-update','approve-changes','reject-changes',
                      'clear-women-only'));
ALTER TABLE directory_moderation_audit DROP CONSTRAINT directory_moderation_audit_check;
ALTER TABLE directory_moderation_audit ADD CONSTRAINT directory_moderation_audit_version_check
    CHECK (CASE WHEN action = 'clear-women-only'
                THEN next_version = previous_version AND next_status = previous_status
                ELSE next_version = previous_version + 1 END);

-- Home banner. Set only by the administration and never charged: no price, payment, package,
-- order or owner column, and it grants no mark. It links either to a listing or to an address.
CREATE TABLE home_banner (
    id uuid PRIMARY KEY,
    business_id uuid REFERENCES directory_business(id) ON DELETE CASCADE,
    url text CHECK (url ~ '^(https://|/)' AND char_length(url) <= 500),
    title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 60),
    subtitle text CHECK (char_length(subtitle) <= 120),
    cta_label text NOT NULL DEFAULT 'Pošalji upit' CHECK (char_length(cta_label) BETWEEN 2 AND 24),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz CHECK (ends_at IS NULL OR ends_at > starts_at),
    active boolean NOT NULL DEFAULT true,
    position integer NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 99),
    created_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    updated_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz,
    CHECK ((business_id IS NULL) <> (url IS NULL)),
    CHECK (updated_by IS NULL OR updated_at IS NOT NULL)
);
CREATE INDEX home_banner_live ON home_banner (position, starts_at) WHERE active;
CREATE INDEX home_banner_business ON home_banner (business_id) WHERE business_id IS NOT NULL;
CREATE TABLE home_banner_image (
    banner_id uuid PRIMARY KEY REFERENCES home_banner(id) ON DELETE CASCADE,
    mime text NOT NULL CHECK (mime = 'image/webp'),
    bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 1600),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 1200)
);

-- Home rows read the newest published listings of one category, of some subcategories or with
-- the women-only statement. Order matches queryPublic: published_at DESC NULLS LAST, id DESC.
CREATE INDEX directory_business_category_pub_idx
    ON directory_business (category_id, published_at DESC NULLS LAST, id DESC)
    WHERE status = 'published' AND deleted_at IS NULL;
CREATE INDEX directory_business_subcategory_pub_idx
    ON directory_business (subcategory_id, published_at DESC NULLS LAST, id DESC)
    WHERE status = 'published' AND deleted_at IS NULL AND subcategory_id IS NOT NULL;
CREATE INDEX directory_business_women_only_idx
    ON directory_business (published_at DESC NULLS LAST, id DESC)
    WHERE women_only_service AND status = 'published' AND deleted_at IS NULL;
