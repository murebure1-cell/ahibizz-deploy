-- Poruke i obavijesti, second round (boards Poruke, Razgovor, Obavijesti, Vrste-obavijesti).
-- Additive only.

-- A message is text (every message until now), one picture, or the card "Termin potvrđen" the
-- server writes into the member's conversation with a business. The appointment is named without
-- a foreign key: message_history_immutable allows no later change of a message, so a reference
-- that had to be emptied would stop the appointment's deletion. A card whose appointment is gone
-- reads as a plain line.
ALTER TABLE message_message
    ADD COLUMN kind text NOT NULL DEFAULT 'text'
        CONSTRAINT message_message_kind_check CHECK (kind IN ('text','image','booking')),
    ADD COLUMN booking_entry_id uuid,
    ADD CONSTRAINT message_message_booking_check CHECK ((kind='booking') = (booking_entry_id IS NOT NULL));
-- One card per appointment, however often the confirmation is told.
CREATE UNIQUE INDEX message_message_booking ON message_message(booking_entry_id)
    WHERE booking_entry_id IS NOT NULL;

-- Only a picture has no text. Where the pictures of the rejected design (0096) were kept because
-- they held rows, their guard would refuse every new picture, and their text-less messages stay
-- as they are: the rule is for new rows (NOT VALID).
DROP TRIGGER IF EXISTS message_text_or_image_guard ON message_message;
ALTER TABLE message_message
    DROP CONSTRAINT message_message_body_check,
    ADD CONSTRAINT message_message_body_check CHECK (
        char_length(body) <= 2000 AND octet_length(body) <= 8000 AND (body <> '' OR kind = 'image')
    ) NOT VALID;

-- The picture of a message: WebP without metadata, private to the two sides of the conversation
-- (GET /api/messaging/threads/{id}/images/{messageId}). Its own name, so it never meets the
-- message_image of 0096 where that table was kept.
CREATE TABLE message_picture (
    message_id uuid PRIMARY KEY REFERENCES message_message(id) ON DELETE CASCADE,
    bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 1600),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 1200)
);

-- Erasing an account replaces the text of its messages with the fixed line (the only change
-- message_history_immutable allows); the pictures of those messages go with it, by a trigger of
-- their own because erase_account_content is replaced whole by later work.
CREATE FUNCTION message_picture_follow_erasure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM message_picture WHERE message_id = NEW.id;
    RETURN NULL;
END $$;
CREATE TRIGGER message_picture_follow_erasure AFTER UPDATE OF body ON message_message
    FOR EACH ROW WHEN (NEW.body = '[Poruka obrisana]')
    EXECUTE FUNCTION message_picture_follow_erasure();

-- The card "Termin potvrđen" is no second notification: the member is told of the confirmation
-- by service / approve (bell, push, e-mail). The three triggers that tell of a message as they
-- were (0048, 0020, 0081), for every other message.
DROP TRIGGER activity_after_message ON message_message;
CREATE TRIGGER activity_after_message AFTER INSERT ON message_message
    FOR EACH ROW WHEN (NEW.kind <> 'booking') EXECUTE FUNCTION account_activity_from_message();
DROP TRIGGER push_after_message ON message_message;
CREATE TRIGGER push_after_message AFTER INSERT ON message_message
    FOR EACH ROW WHEN (NEW.kind <> 'booking') EXECUTE FUNCTION push_queue_message();
DROP TRIGGER native_push_after_message ON message_message;
CREATE TRIGGER native_push_after_message AFTER INSERT ON message_message
    FOR EACH ROW WHEN (NEW.kind <> 'booking') EXECUTE FUNCTION native_push_queue_message();

-- Notifications: the owner's answer to a review and the reminder of an appointment, beside every
-- earlier kind and action (the lists of 0114 and 0117 in full).
ALTER TABLE account_activity
  DROP CONSTRAINT account_activity_kind_check,
  DROP CONSTRAINT account_activity_action_check;
ALTER TABLE account_activity
  ADD CONSTRAINT account_activity_kind_check CHECK (kind IN
    ('message','service','rental','stay','reel','connection','social_post','offer','admin','business','job',
     'partnership','badge','review')),
  ADD CONSTRAINT account_activity_action_check CHECK (
    (kind='message' AND action='message')
    OR (kind='reel' AND action IN ('published','rejected'))
    OR (kind='service' AND action IN ('request','approve','decline','cancel','complete','reschedule','propose','reminder'))
    OR (kind IN ('rental','stay') AND action IN ('request','approve','decline','cancel','complete'))
    OR (kind='connection' AND action IN ('request','accept'))
    OR (kind='social_post' AND action='waiting')
    OR (kind='offer' AND action='published')
    OR (kind='admin' AND action IN ('business','changes','reel','review'))
    OR (kind='business' AND action IN ('published','returned'))
    OR (kind='job' AND action IN ('applied','answered','declined','hidden'))
    OR (kind='partnership' AND action IN ('request','confirm','hidden'))
    OR (kind='badge' AND action='earned')
    OR (kind='review' AND action='reply')
  );

-- The two queueing functions as they were (0114); 'review' follows the choice for messages.
CREATE OR REPLACE FUNCTION push_queue_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM auth_account_preferences ap
    WHERE ap.user_id=NEW.recipient_id
      AND ((NEW.kind='reel' AND NOT ap.push_reels)
        OR (NEW.kind IN ('service','rental','stay') AND NOT ap.push_bookings)
        OR (NEW.kind IN ('connection','job','partnership','badge') AND NOT ap.push_connections)
        OR (NEW.kind='offer' AND NOT ap.push_offers)
        OR (NEW.kind='review' AND NOT ap.push_messages))
  ) THEN
    RETURN NEW;
  END IF;
  INSERT INTO push_delivery(device_id,kind,activity_id)
    SELECT d.id,'activity',NEW.id
    FROM push_device d JOIN auth_session s ON s.id=d.session_id AND s."userId"=d.user_id
    WHERE d.user_id=NEW.recipient_id AND s."expiresAt">clock_timestamp()
    ON CONFLICT (device_id,activity_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION native_push_queue_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM auth_account_preferences ap
    WHERE ap.user_id=NEW.recipient_id
      AND ((NEW.kind='reel' AND NOT ap.push_reels)
        OR (NEW.kind IN ('service','rental','stay') AND NOT ap.push_bookings)
        OR (NEW.kind IN ('connection','job','partnership','badge') AND NOT ap.push_connections)
        OR (NEW.kind='offer' AND NOT ap.push_offers)
        OR (NEW.kind='review' AND NOT ap.push_messages))
  ) THEN
    RETURN NEW;
  END IF;
  INSERT INTO push_delivery(native_device_id,kind,activity_id)
    SELECT d.id,'activity',NEW.id
    FROM native_push_device d JOIN auth_session s ON s.id=d.session_id AND s."userId"=d.user_id
    WHERE d.user_id=NEW.recipient_id AND d.enabled AND s."expiresAt">clock_timestamp()
    ON CONFLICT (native_device_id,activity_id) DO NOTHING;
  RETURN NEW;
END;
$$;
