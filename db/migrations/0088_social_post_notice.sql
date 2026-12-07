-- A post prepared for AhiBizz's networks (0087) tells its owner it waits for approval: a row of
-- the notification list (0048), so the existing activity triggers queue the push for every
-- browser (0048) and native (0081) device. The owner's decision marks the row read.
ALTER TABLE account_activity
  DROP CONSTRAINT account_activity_kind_check,
  DROP CONSTRAINT account_activity_action_check,
  ADD CONSTRAINT account_activity_kind_check
    CHECK (kind IN ('message','service','rental','stay','reel','connection','social_post')),
  ADD CONSTRAINT account_activity_action_check CHECK (
    (kind='message' AND action='message')
    OR (kind='reel' AND action IN ('published','rejected'))
    OR (kind IN ('service','rental','stay') AND action IN ('request','approve','decline','cancel','complete'))
    OR (kind='connection' AND action IN ('request','accept'))
    OR (kind='social_post' AND action='waiting')
  );

CREATE FUNCTION account_activity_from_social_post() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,owner_side,created_at)
    VALUES (NEW.account_id,'social_post',NEW.id,1,'waiting',NEW.business_id,true,NEW.created_at)
  ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER activity_after_social_post AFTER INSERT ON social_post
FOR EACH ROW EXECUTE FUNCTION account_activity_from_social_post();

-- Posts that wait now are listed once; their push, if any, is queued by the same triggers.
INSERT INTO account_activity(recipient_id,kind,subject_id,version,action,business_id,owner_side,created_at)
SELECT p.account_id,'social_post',p.id,1,'waiting',p.business_id,true,p.created_at
FROM social_post p WHERE p.status='waiting'
ON CONFLICT (recipient_id,kind,subject_id,version) DO NOTHING;
