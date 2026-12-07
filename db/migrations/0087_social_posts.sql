-- Posts for AhiBizz's own Facebook and Instagram (owner's decisions of 2026-12-07, canvas
-- "AhiBizz marketing"). Startup gives one a month, Business four, per account; Basic none.
-- AhiBizz prepares the text from the business, the owner approves, changes or refuses it, and
-- the administration publishes it by hand and marks it published. No post leaves without the
-- owner's approval. The picture is the business's own (directory_business_image), read when shown.
CREATE TABLE social_post (
    id uuid PRIMARY KEY,
    account_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE CASCADE,
    period text NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 4),
    body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
    status text NOT NULL DEFAULT 'waiting'
        CHECK (status IN ('waiting', 'approved', 'refused', 'published')),
    decided_at timestamptz,
    published_at timestamptz,
    published_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    link text CHECK (link IS NULL OR (char_length(link) <= 500 AND link ~ '^https://')),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, period, slot),
    CHECK ((status = 'waiting') = (decided_at IS NULL)),
    CHECK ((status = 'published') = (published_at IS NOT NULL))
);
CREATE INDEX social_post_status_idx ON social_post (status, created_at);
