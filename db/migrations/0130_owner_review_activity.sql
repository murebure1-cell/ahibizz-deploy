-- A new review is told to the business's owner in the bell and on her phone, not only by e-mail (the
-- owner's request of 2026-12-21). The row is written with the e-mail (queueReviewNotice), once a
-- review; push follows her choice for messages, as the answer to a review does. Additive only: the
-- list of 0119 in full, with 'review' beside 'reply'.
ALTER TABLE account_activity DROP CONSTRAINT account_activity_action_check;
ALTER TABLE account_activity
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
    OR (kind='review' AND action IN ('reply','review'))
  );
