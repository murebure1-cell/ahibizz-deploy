-- Two e-mails the owner asked for on 2026-11-30, before he opens the app. These tables only note
-- what was sent to whom; the person's name and address stay in auth_user, as for everybody.

-- "AhiBizz je otvoren": one row per account the administration's action reached. The row is
-- written when the action first takes the account and is never removed by a later press, so
-- nobody gets the message twice.
CREATE TABLE opening_mail (
    user_id text PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE,
    -- The identity of the one message, the same on every attempt to send it.
    mail_id uuid NOT NULL UNIQUE,
    -- When the action first took this account. The first of these is the moment the opening
    -- mail began; accounts made after it are not written to (they registered in an open app).
    claimed_at timestamptz NOT NULL DEFAULT now(),
    -- The start of the last attempt to send. It also keeps two senders off the same row.
    attempt_at timestamptz,
    failures integer NOT NULL DEFAULT 0 CHECK (failures >= 0),
    sent_at timestamptz
);
CREATE INDEX opening_mail_waiting ON opening_mail (attempt_at) WHERE sent_at IS NULL;

-- The e-mail to the administration that accounts wait for approval: one row per administration
-- account that got it, with the moment of its last message, which keeps it to one message in
-- ten minutes.
CREATE TABLE approval_review_mail (
    recipient_id text PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE,
    last_sent_at timestamptz,
    -- The start of the last attempt to send; a failed one rests before the next.
    attempt_at timestamptz,
    failures integer NOT NULL DEFAULT 0 CHECK (failures >= 0)
);

-- Which waiting account was already named to which administration account. A restart or a
-- second instance never names it again.
CREATE TABLE approval_review_notice (
    recipient_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
    announced_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (recipient_id, user_id)
);
-- For the foreign key's ON DELETE CASCADE from the named account.
CREATE INDEX approval_review_notice_user ON approval_review_notice (user_id);
