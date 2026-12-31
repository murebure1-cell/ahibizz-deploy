-- Glasovne poruke (the owner, 2026-12-31: "ti to napravi, integriši"). Additive only.

-- A voice message carries the fixed line "Glasovna poruka" as its text, like the card of 0119, so
-- the bell and an older installed app read it as a plain line. The sound is a row of its own.
ALTER TABLE message_message
    DROP CONSTRAINT message_message_kind_check,
    ADD CONSTRAINT message_message_kind_check CHECK (kind IN ('text','image','booking','audio'));

-- The sound of a message, private to the two sides of the conversation
-- (GET /api/messaging/threads/{id}/audio/{messageId}). `levels` is how loud it is along the way,
-- one hexadecimal digit a bar, measured by the phone while recording; only for the drawing.
CREATE TABLE message_voice (
    message_id uuid PRIMARY KEY REFERENCES message_message(id) ON DELETE CASCADE,
    bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 3145728),
    mime text NOT NULL CHECK (mime IN ('audio/mp4','audio/webm')),
    duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 1 AND 180000),
    levels text NOT NULL CHECK (levels ~ '^[0-9a-f]{0,48}$')
);
-- Sound does not compress further; without this every read and write tries.
ALTER TABLE message_voice ALTER COLUMN bytes SET STORAGE EXTERNAL;

-- "Obriši za sve" and the erasure of an account both replace the text with the fixed line; the
-- sound goes with it, as the picture does (message_picture_follow_erasure).
CREATE FUNCTION message_voice_follow_erasure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM message_voice WHERE message_id = NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER message_voice_follow_erasure AFTER UPDATE OF body ON message_message
    FOR EACH ROW WHEN (NEW.body = '[Poruka obrisana]')
    EXECUTE FUNCTION message_voice_follow_erasure();

-- What was already reported stays with its report (0127), the sound too.
ALTER TABLE message_deleted_copy ADD COLUMN voice bytea;
