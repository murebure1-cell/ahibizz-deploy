-- A reported conversation stays readable by the administration after the report is handled (the
-- owner's decision of 2026-12-12: "neka ostane dok ja ne obrišem"). The way in is still only a
-- report of that conversation sent by one of its two people; it closes when the administration
-- deletes the report (or the account of the person who sent it is erased, which deletes it too).
-- So the guard of the record of openings (migration 0098) no longer asks for an open report.
CREATE OR REPLACE FUNCTION reported_conversation_view_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM support_request r JOIN message_thread t ON t.id=NEW.thread_id
        WHERE r.id=NEW.request_id AND r.subject='conversation'
            AND lower(r.reference)=NEW.thread_id::text
            AND r.actor_id IN (t.left_user_id,t.right_user_id)
    ) THEN
        RAISE EXCEPTION 'reported_conversation_view_without_report' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END;
$$;
