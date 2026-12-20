-- A blog article's picture (docs: API.md Dio 7, 2026-12-20): set by the administration in the
-- article editor, shown on the blog list and the article in the Play app. One per article, stored
-- like the home banner's picture (0074): WebP, at most 1600 x 1200. No article gets one by itself.
CREATE TABLE blog_article_image (
    article_slug text PRIMARY KEY REFERENCES blog_article(slug) ON DELETE CASCADE,
    mime text NOT NULL CHECK (mime = 'image/webp'),
    bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 1600),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 1200),
    updated_at timestamptz NOT NULL DEFAULT now()
);
