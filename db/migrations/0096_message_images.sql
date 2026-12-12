-- A picture in a message (owner's decision of 2026-12-12, "ok radi"; the mark "Pročitano" of the
-- same decision needs nothing here: it reads message_thread_member.read_sequence of the other side).
--
-- One picture per message, private to the two people of the conversation. It is uploaded first,
-- as a row without a message that only its uploader may send, and joins a message of the same
-- sender in the same conversation when that message is sent. A picture that never joined a
-- message is cleared out by the next upload after an hour. Both sizes are stored as WebP without
-- metadata; nothing here is ever answered from a public address.
CREATE TABLE message_image (
    id uuid PRIMARY KEY,
    thread_id uuid NOT NULL REFERENCES message_thread(id) ON DELETE RESTRICT,
    uploader_user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    message_id uuid UNIQUE REFERENCES message_message(id) ON DELETE CASCADE,
    mime text NOT NULL CHECK (mime='image/webp'),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 1600),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 1200),
    bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
    thumb bytea NOT NULL CHECK (octet_length(thumb) BETWEEN 1 AND 262144),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX message_image_waiting ON message_image(created_at) WHERE message_id IS NULL;
CREATE INDEX message_image_uploader ON message_image(uploader_user_id);

-- A picture starts without a message and belongs to a participant of its conversation.
CREATE FUNCTION message_image_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent message_thread%ROWTYPE;
BEGIN
    SELECT * INTO parent FROM message_thread WHERE id=NEW.thread_id FOR SHARE;
    IF parent.id IS NULL OR NEW.uploader_user_id NOT IN (parent.left_user_id,parent.right_user_id)
        OR NEW.message_id IS NOT NULL THEN
        RAISE EXCEPTION 'message_image_invalid_upload' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER message_image_insert_guard BEFORE INSERT ON message_image
FOR EACH ROW EXECUTE FUNCTION message_image_insert_guard();

-- Its bytes, its conversation and its uploader never change.
CREATE FUNCTION message_image_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'message_image_is_immutable' USING ERRCODE='23514';
END;
$$;
CREATE TRIGGER message_image_content_immutable
BEFORE UPDATE OF id,thread_id,uploader_user_id,mime,width,height,bytes,thumb,created_at ON message_image
FOR EACH ROW EXECUTE FUNCTION message_image_immutable();

-- The one change it ever sees: it joins a message, once, and only its uploader's own message in
-- the same conversation. So a picture can never reach a conversation it was not uploaded to.
CREATE FUNCTION message_image_attach_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.message_id IS NOT NULL OR NEW.message_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM message_message m WHERE m.id=NEW.message_id
            AND m.thread_id=NEW.thread_id AND m.sender_user_id=NEW.uploader_user_id
    ) THEN
        RAISE EXCEPTION 'message_image_invalid_message' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER message_image_attach_guard BEFORE UPDATE OF message_id ON message_image
FOR EACH ROW EXECUTE FUNCTION message_image_attach_guard();

-- A message that carries a picture may have no text; any other message still needs some.
ALTER TABLE message_message
    DROP CONSTRAINT message_message_body_check,
    ADD CONSTRAINT message_message_body_check
        CHECK (char_length(body) <= 2000 AND octet_length(body) <= 8000);
CREATE FUNCTION message_text_or_image_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM message_image WHERE message_id=NEW.id) THEN
        RAISE EXCEPTION 'message_text_or_image_required' USING ERRCODE='23514';
    END IF;
    RETURN NULL;
END;
$$;
-- Deferred: the message is written first and its picture joins it in the same transaction.
CREATE CONSTRAINT TRIGGER message_text_or_image_guard AFTER INSERT ON message_message
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.body='')
EXECUTE FUNCTION message_text_or_image_guard();

-- A picture follows its message. Erasing an account replaces the text of its messages with the
-- fixed line (erase_account_content; the only change message_history_immutable allows), and the
-- pictures of those messages are deleted with it, whichever way the erasure was started.
CREATE FUNCTION message_image_follow_erasure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM message_image WHERE message_id=NEW.id;
    RETURN NULL;
END;
$$;
CREATE TRIGGER message_image_follow_erasure AFTER UPDATE OF body ON message_message
FOR EACH ROW WHEN (NEW.body='[Poruka obrisana]')
EXECUTE FUNCTION message_image_follow_erasure();
