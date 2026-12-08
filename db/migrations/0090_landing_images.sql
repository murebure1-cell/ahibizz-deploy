-- Pictures the owner puts on the landing page in place of the built sample photos (landing
-- editor, 2026-12-08). Each upload is resized to WebP by the application before it is stored;
-- the landing document in platform_settings ('landing.editor') names the one each place shows.
-- The pictures are public once published, so nothing private is ever stored here.
CREATE TABLE landing_image (
    id uuid PRIMARY KEY,
    bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 2000),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 2000),
    created_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
-- Erasing or removing an account clears its name from its uploads without scanning the table.
CREATE INDEX landing_image_created_by_idx ON landing_image (created_by);
