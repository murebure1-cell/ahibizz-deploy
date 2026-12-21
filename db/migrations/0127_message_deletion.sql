-- Deleting a conversation for oneself and one's own message for both (the owner's decision of
-- 2026-12-21, "Napravi oboje"). Additive only.

-- A participant who deleted the conversation no longer sees it up to this message; the other side
-- keeps it. A newer message brings the conversation back with only what came after. Everything
-- cleared counts as read.
ALTER TABLE message_thread_member
    ADD COLUMN cleared_sequence integer
        CONSTRAINT message_member_cleared_check CHECK (cleared_sequence BETWEEN 0 AND read_sequence);

-- A deleted message loses its text and picture. Only when the conversation had already been
-- reported does a copy stay, with that report: deleting must not remove what was reported. It
-- goes with the report, and with the account of the person who wrote it.
CREATE TABLE message_deleted_copy (
    message_id uuid PRIMARY KEY REFERENCES message_message(id) ON DELETE CASCADE,
    report_id uuid NOT NULL REFERENCES support_request(id) ON DELETE CASCADE,
    body text NOT NULL,
    picture bytea,
    deleted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX message_deleted_copy_report ON message_deleted_copy(report_id);

-- History as 0051 left it, but the text may be replaced by the fixed line also while the sender's
-- account stands: her own deletion. The card of an appointment is the server's and stays.
CREATE OR REPLACE FUNCTION message_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='message_message' AND TG_OP='UPDATE' THEN
    IF NEW.body='[Poruka obrisana]' AND
       (to_jsonb(NEW)-'body')=(to_jsonb(OLD)-'body') AND
       (OLD.kind<>'booking' OR
        EXISTS(SELECT 1 FROM auth_user WHERE id=OLD.sender_user_id AND erased_at IS NOT NULL))
    THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'message_history_is_immutable' USING ERRCODE='23514';
END $$;

CREATE FUNCTION message_deleted_copy_follow_erasure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM message_deleted_copy WHERE message_id=NEW.id
        AND EXISTS(SELECT 1 FROM auth_user WHERE id=NEW.sender_user_id AND erased_at IS NOT NULL);
    RETURN NULL;
END $$;
CREATE TRIGGER message_deleted_copy_follow_erasure AFTER UPDATE OF body ON message_message
    FOR EACH ROW WHEN (NEW.body='[Poruka obrisana]')
    EXECUTE FUNCTION message_deleted_copy_follow_erasure();
