-- "Novosti u aplikaciji" (the owner's "ok radi" of 2026-12-12 to the Airbnb pattern of an
-- announcement of what is new): the administration writes a short announcement, and a signed-in
-- person sees the newest published one she has not seen, once, when she opens the app.
-- Nothing here sends an e-mail or a push notification, names a price or a payment, or grants a
-- mark, a membership or anything else.
CREATE TABLE app_news (
    id uuid PRIMARY KEY,
    -- A draft is published once and may then be withdrawn; neither step goes back.
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'withdrawn')),
    -- Bosnian, the source language; the other languages stand in app_news_translation.
    title text NOT NULL CHECK (
        title = btrim(title) AND char_length(title) BETWEEN 2 AND 60 AND title !~ '[[:cntrl:]]'
    ),
    body text NOT NULL CHECK (body = btrim(body) AND char_length(body) BETWEEN 2 AND 500),
    button_label text CHECK (
        button_label = btrim(button_label) AND char_length(button_label) BETWEEN 2 AND 30
        AND button_label !~ '[[:cntrl:]]'
    ),
    -- Always a page of this app and never another address: one slash, then a letter or a digit.
    -- The server takes it from its own list of pages (src/lib/app-news.ts); this guard holds
    -- even if it did not.
    button_target text CHECK (
        button_target ~ '^/[a-z0-9][A-Za-z0-9/?&=_-]*$' AND char_length(button_target) <= 200
    ),
    -- "Prikazuj do": the last day (on Sarajevo's clock) the announcement is shown; none, no end.
    shows_until date,
    published_at timestamptz,
    withdrawn_at timestamptz,
    created_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    updated_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz,
    CHECK ((button_label IS NULL) = (button_target IS NULL)),
    CHECK ((status = 'draft') = (published_at IS NULL)),
    CHECK ((status = 'withdrawn') = (withdrawn_at IS NOT NULL))
);
-- The person's read: the newest published announcement after a moment.
CREATE INDEX app_news_published_idx ON app_news (published_at DESC) WHERE status = 'published';

-- A translation is whole or absent: who has none reads the Bosnian text.
CREATE TABLE app_news_translation (
    news_id uuid NOT NULL REFERENCES app_news(id) ON DELETE CASCADE,
    locale text NOT NULL CHECK (locale IN ('en', 'de', 'ar', 'tr')),
    title text NOT NULL CHECK (
        title = btrim(title) AND char_length(title) BETWEEN 2 AND 60 AND title !~ '[[:cntrl:]]'
    ),
    body text NOT NULL CHECK (body = btrim(body) AND char_length(body) BETWEEN 2 AND 500),
    button_label text CHECK (
        button_label = btrim(button_label) AND char_length(button_label) BETWEEN 2 AND 30
        AND button_label !~ '[[:cntrl:]]'
    ),
    PRIMARY KEY (news_id, locale)
);

-- What an account has seen: one row an account. Closing an announcement marks it and every
-- older one as seen, so the row keeps only the publication time of the newest one closed (and
-- which one it was, and when). It is read on every device of the account. The erasure of an
-- account deletes the row (src/server/account-erasure.ts).
CREATE TABLE app_news_seen (
    user_id text PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE,
    seen_through timestamptz NOT NULL,
    news_id uuid REFERENCES app_news(id) ON DELETE SET NULL,
    seen_at timestamptz NOT NULL DEFAULT now()
);
