-- "Sadržaj → Prijevodi" as the owner approved it on 2026-12-23: the words of the website, changed
-- without a release.
--
-- A row is one built text, named by its Bosnian words in the code (the key of the catalogue), and
-- holds only the languages whose words were changed. A text that reads as built has no row.
--
-- Safe on a live database with rows: one new, empty table.

CREATE TABLE content_text (
    source text PRIMARY KEY CHECK (char_length(source) BETWEEN 1 AND 1200),
    words jsonb NOT NULL CHECK (jsonb_typeof(words)='object' AND words<>'{}'::jsonb),
    updated_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
