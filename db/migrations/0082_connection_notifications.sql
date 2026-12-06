-- A friend request notifies the person asked, and its acceptance notifies the person who asked
-- (the owner's request of 2026-12-06). Both are rows of the notification list (0048), so the
-- existing activity triggers queue the push for every browser (0048) and native (0081) device.
-- A person may switch the kind off; an absent preference row means on, as for the other kinds.
ALTER TABLE auth_account_preferences
  ADD COLUMN push_connections boolean NOT NULL DEFAULT true;

-- The three checks of 0048 that name a kind were left unnamed, so they are found by their text.
DO $$
DECLARE
  named record;
BEGIN
  FOR named IN
    SELECT conname FROM pg_constraint
    WHERE conrelid='account_activity'::regclass AND contype='c'
      AND pg_get_constraintdef(oid) LIKE '%kind%'
  LOOP
    EXECUTE format('ALTER TABLE account_activity DROP CONSTRAINT %I', named.conname);
  END LOOP;
END;
$$;
ALTER TABLE account_activity
  ADD CONSTRAINT account_activity_kind_check
    CHECK (kind IN ('message','service','rental','stay','reel','connection')),
  ADD CONSTRAINT account_activity_action_check CHECK (
    (kind='message' AND action='message')
    OR (kind='reel' AND action IN ('published','rejected'))
    OR (kind IN ('service','rental','stay') AND action IN ('request','approve','decline','cancel','complete'))
    OR (kind='connection' AND action IN ('request','accept'))
  ),
  ADD CONSTRAINT account_activity_business_check
    CHECK (kind IN ('message','connection') OR business_id IS NOT NULL);

-- The row is for the other person of the pair: the one asked, or on acceptance the one who asked.
-- Its version is the connection's, so a request that was withdrawn or answered no longer matches
-- and is neither sent nor listed. A blocked pair gets no row.
CREATE FUNCTION account_activity_from_connection() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,created_at)
    SELECT CASE WHEN c.left_user_id=NEW.actor_user_id THEN c.right_user_id ELSE c.left_user_id END,
      'connection',c.id,NEW.next_version,NEW.action,NEW.created_at
    FROM people_connection c
    WHERE c.id=NEW.connection_id AND NEW.actor_user_id IN (c.left_user_id,c.right_user_id)
      AND NOT people_contact_blocked(c.left_user_id,c.right_user_id)
  ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER activity_after_connection AFTER INSERT ON people_connection_event
FOR EACH ROW WHEN (NEW.action IN ('request','accept'))
EXECUTE FUNCTION account_activity_from_connection();

-- The two queueing functions as they were (0062, 0081), with the new choice beside the others.
CREATE OR REPLACE FUNCTION push_queue_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM auth_account_preferences ap
    WHERE ap.user_id=NEW.recipient_id
      AND ((NEW.kind='reel' AND NOT ap.push_reels)
        OR (NEW.kind IN ('service','rental','stay') AND NOT ap.push_bookings)
        OR (NEW.kind='connection' AND NOT ap.push_connections))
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
        OR (NEW.kind='connection' AND NOT ap.push_connections))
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

-- Requests that wait now are listed and notified once, through the same triggers. A queued push
-- normally lives ten minutes; these get an hour, so a slow start after the migration loses none.
INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,created_at)
SELECT CASE WHEN c.requester_user_id=c.left_user_id THEN c.right_user_id ELSE c.left_user_id END,
  'connection',c.id,c.version,'request',c.updated_at
FROM people_connection c
WHERE c.status='pending' AND NOT people_contact_blocked(c.left_user_id,c.right_user_id)
ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING;
UPDATE push_delivery SET expires_at=clock_timestamp()+interval '1 hour'
WHERE activity_id IN (SELECT id FROM account_activity WHERE kind='connection');
