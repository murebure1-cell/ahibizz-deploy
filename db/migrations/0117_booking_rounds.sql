-- Termini, second round (boards Zakaži, Zahtjevi, Detalj-termina, Kalendar, Radno-vrijeme, Ponuda).
-- Additive only: every column has a default that keeps today's behaviour.

-- "Potvrđujem sama" and "Pauza između termina".
ALTER TABLE booking_settings
    ADD COLUMN manual_confirm boolean NOT NULL DEFAULT true,
    ADD COLUMN buffer_minutes smallint NOT NULL DEFAULT 0
        CONSTRAINT booking_settings_buffer_check CHECK (buffer_minutes BETWEEN 0 AND 60 AND buffer_minutes % 5 = 0);

-- The member's note with a request, and the owner's proposal of another time ("Drugo vrijeme").
-- A proposal stands only on a request that still waits; it holds no time.
ALTER TABLE booking_entry
    ADD COLUMN note text CONSTRAINT booking_entry_note_check CHECK (char_length(note) BETWEEN 1 AND 300),
    ADD COLUMN proposed_starts_at timestamptz,
    ADD COLUMN proposed_ends_at timestamptz,
    ADD CONSTRAINT booking_entry_proposal_check CHECK (
        (proposed_starts_at IS NULL AND proposed_ends_at IS NULL)
        OR (proposed_starts_at IS NOT NULL AND proposed_ends_at > proposed_starts_at
            AND status = 'requested' AND kind = 'customer'));

ALTER TABLE booking_entry_event
    DROP CONSTRAINT booking_entry_event_action_check,
    ADD CONSTRAINT booking_entry_event_action_check CHECK (action IN
        ('create','approve','decline','cancel','complete','reschedule','propose','accept'));

-- Breaks inside the working day and days off ("Pauze", "Neradni dani"). Their shape is checked by
-- readBusinessDetails (src/lib/business-details.ts); the database bounds only their number.
ALTER TABLE directory_business_details
    ADD COLUMN breaks jsonb NOT NULL DEFAULT '[]'
        CONSTRAINT directory_business_details_breaks_check
        CHECK (jsonb_typeof(breaks) = 'array' AND jsonb_array_length(breaks) <= 10),
    ADD COLUMN closures jsonb NOT NULL DEFAULT '[]'
        CONSTRAINT directory_business_details_closures_check
        CHECK (jsonb_typeof(closures) = 'array' AND jsonb_array_length(closures) <= 30);

-- Notifications: a moved appointment and a proposed time, beside every earlier kind and action
-- (the list of 0114 in full).
ALTER TABLE account_activity
  DROP CONSTRAINT account_activity_action_check;
ALTER TABLE account_activity
  ADD CONSTRAINT account_activity_action_check CHECK (
    (kind='message' AND action='message')
    OR (kind='reel' AND action IN ('published','rejected'))
    OR (kind='service' AND action IN ('request','approve','decline','cancel','complete','reschedule','propose'))
    OR (kind IN ('rental','stay') AND action IN ('request','approve','decline','cancel','complete'))
    OR (kind='connection' AND action IN ('request','accept'))
    OR (kind='social_post' AND action='waiting')
    OR (kind='offer' AND action='published')
    OR (kind='admin' AND action IN ('business','changes','reel','review'))
    OR (kind='business' AND action IN ('published','returned'))
    OR (kind='job' AND action IN ('applied','answered','declined','hidden'))
    OR (kind='partnership' AND action IN ('request','confirm','hidden'))
    OR (kind='badge' AND action='earned')
  );

-- The function of 0048 with one change: the member's 'accept' of a proposed time reaches the owner
-- as 'approve' ("Termin je potvrđen"). 'reschedule' and 'propose' pass through as they are.
CREATE OR REPLACE FUNCTION account_activity_from_appointment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  entry record;
  category text;
  event_version integer;
  event_action text;
  to_owner boolean;
  recipient text;
BEGIN
  IF TG_TABLE_NAME='booking_entry_event' THEN
    category := 'service';
    event_version := NEW.next_version;
    event_action := CASE NEW.action WHEN 'create' THEN 'request' WHEN 'accept' THEN 'approve' ELSE NEW.action END;
    SELECT e.id,e.business_id,e.customer_user_id AS customer,e.business_owner_user_id AS owner
      INTO entry FROM booking_entry e WHERE e.id=NEW.entry_id AND e.kind='customer';
  ELSIF TG_TABLE_NAME='rental_booking_event' THEN
    category := 'rental';
    event_version := NEW.version;
    event_action := NEW.action;
    SELECT e.id,e.business_id,e.customer_id AS customer,b.owner_user_id AS owner
      INTO entry FROM rental_booking e JOIN directory_business b ON b.id=e.business_id
      WHERE e.id=NEW.booking_id AND e.kind='customer';
  ELSE
    category := 'stay';
    event_version := NEW.version;
    event_action := NEW.action;
    SELECT e.id,e.business_id,e.customer_id AS customer,b.owner_user_id AS owner
      INTO entry FROM stay_booking e JOIN directory_business b ON b.id=e.business_id
      WHERE e.id=NEW.booking_id AND e.kind='customer';
  END IF;
  IF NOT FOUND OR event_action='block' THEN RETURN NEW; END IF;
  to_owner := NEW.actor_user_id=entry.customer;
  recipient := CASE WHEN to_owner THEN entry.owner ELSE entry.customer END;
  IF recipient IS NULL OR recipient=NEW.actor_user_id THEN RETURN NEW; END IF;
  INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,owner_side,created_at)
  VALUES(recipient,category,entry.id,event_version,event_action,entry.business_id,to_owner,NEW.created_at)
  ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING;
  RETURN NEW;
END;
$$;

-- Erasure. erase_account_content() clears the guest's name and contact on her appointments; her
-- note goes the same way, by a trigger of its own because that function is replaced whole by
-- later work (as 0112 to 0116 do).
CREATE FUNCTION erase_booking_notes_of_erased_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE booking_entry SET note=NULL WHERE customer_user_id=NEW.id AND note IS NOT NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER erase_booking_notes_of_erased_account AFTER UPDATE OF erased_at ON auth_user
    FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL)
    EXECUTE FUNCTION erase_booking_notes_of_erased_account();
