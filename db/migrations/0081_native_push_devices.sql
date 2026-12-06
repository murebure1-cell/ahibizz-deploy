-- The native Android app receives push through Firebase Cloud Messaging. A device is named by
-- its FCM registration token and belongs to the sign-in that registered it, like a browser's
-- subscription (0020): signing out, or an expired session, ends its notifications.
CREATE TABLE native_push_device (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token text NOT NULL UNIQUE CHECK (length(token) BETWEEN 32 AND 2048),
    platform text NOT NULL DEFAULT 'android' CHECK (platform IN ('android')),
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    session_id text NOT NULL REFERENCES auth_session(id) ON DELETE CASCADE,
    enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    seen_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX native_push_device_user ON native_push_device(user_id);
CREATE INDEX native_push_device_session ON native_push_device(session_id);

-- One queue for both kinds of device: a delivery names a browser or a native device, never both.
ALTER TABLE push_delivery
  ALTER COLUMN device_id DROP NOT NULL,
  ADD COLUMN native_device_id uuid REFERENCES native_push_device(id) ON DELETE CASCADE,
  ADD CONSTRAINT push_delivery_one_device CHECK ((device_id IS NULL) <> (native_device_id IS NULL)),
  ADD CONSTRAINT push_delivery_native_no_test CHECK (native_device_id IS NULL OR kind<>'test'),
  ADD UNIQUE(native_device_id,message_id),
  ADD UNIQUE(native_device_id,activity_id);

-- The same events and the same choices (0062) as for a browser; the browser triggers stay as
-- they are.
CREATE FUNCTION native_push_queue_message() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO push_delivery(native_device_id,kind,message_id)
        SELECT d.id,'message',NEW.id
        FROM message_thread_member member JOIN native_push_device d ON d.user_id=member.user_id
        JOIN auth_session s ON s.id=d.session_id AND s."userId"=d.user_id
        WHERE member.thread_id=NEW.thread_id AND member.user_id<>NEW.sender_user_id
          AND NOT member.blocked AND d.enabled AND s."expiresAt">clock_timestamp()
          AND NOT EXISTS (
            SELECT 1 FROM auth_account_preferences ap
            WHERE ap.user_id=member.user_id AND NOT ap.push_messages
          );
    RETURN NEW;
END;
$$;
CREATE TRIGGER native_push_after_message AFTER INSERT ON message_message
FOR EACH ROW EXECUTE FUNCTION native_push_queue_message();

CREATE FUNCTION native_push_queue_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM auth_account_preferences ap
    WHERE ap.user_id=NEW.recipient_id
      AND ((NEW.kind='reel' AND NOT ap.push_reels)
        OR (NEW.kind IN ('service','rental','stay') AND NOT ap.push_bookings))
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
CREATE TRIGGER native_push_after_activity AFTER INSERT ON account_activity FOR EACH ROW
WHEN (NEW.kind<>'message') EXECUTE FUNCTION native_push_queue_activity();
