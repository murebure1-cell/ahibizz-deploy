-- A reported conversation, read by the administration (the owner's decision of 2026-12-12:
-- "Smije li administracija vidjeti prijavljeni razgovor? – da"). The administration reads a
-- conversation only from an open report that one of its two people sent (support_request,
-- subject 'conversation'); there is no other way in, and nothing here lets it write or delete.
-- Each opening is written down here: who of the administration, which conversation, from which
-- report, when. The row holds no text of a message and no name.
CREATE TABLE reported_conversation_view (
    id uuid PRIMARY KEY,
    -- The report it was opened from. Not a foreign key: the report is deleted with the account
    -- of the person who sent it (erase_account_content), and this record stays.
    request_id uuid NOT NULL,
    thread_id uuid NOT NULL REFERENCES message_thread(id) ON DELETE RESTRICT,
    operator_user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
    viewed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX reported_conversation_view_thread ON reported_conversation_view(thread_id, viewed_at);
CREATE INDEX reported_conversation_view_operator ON reported_conversation_view(operator_user_id, viewed_at);

-- Written only for an open report of that conversation, sent by one of its two people.
CREATE FUNCTION reported_conversation_view_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM support_request r JOIN message_thread t ON t.id=NEW.thread_id
        WHERE r.id=NEW.request_id AND r.subject='conversation' AND r.resolved_at IS NULL
            AND lower(r.reference)=NEW.thread_id::text
            AND r.actor_id IN (t.left_user_id,t.right_user_id)
    ) THEN
        RAISE EXCEPTION 'reported_conversation_view_without_report' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER reported_conversation_view_guard BEFORE INSERT ON reported_conversation_view
FOR EACH ROW EXECUTE FUNCTION reported_conversation_view_guard();

-- A record of what the administration did is neither changed nor deleted.
CREATE FUNCTION reported_conversation_view_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'reported_conversation_view_is_immutable' USING ERRCODE='23514';
END;
$$;
CREATE TRIGGER reported_conversation_view_immutable BEFORE UPDATE OR DELETE ON reported_conversation_view
FOR EACH ROW EXECUTE FUNCTION reported_conversation_view_immutable();
