-- The three mails about a place paid with Ahi credits (boards "Mail: Sponzorisano počelo /
-- ističe / isteklo", 2026-12-07): when it starts showing, three days before it ends, and when it
-- has ended. Queued by the billing sweep, sent by the mail worker with the same claim, lease and
-- back-off as the membership reminders of 0079. One row per kind and place; nothing about the
-- place is copied here, the mail reads it when it is sent.
CREATE TABLE promotion_notice_mail (
    id uuid PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('started', 'ending', 'ended')),
    order_id uuid NOT NULL REFERENCES promotion_order(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    failures integer NOT NULL DEFAULT 0 CHECK (failures BETWEEN 0 AND 12),
    claim_id uuid,
    accepted_at timestamptz,
    skipped_at timestamptz,
    CHECK (accepted_at IS NULL OR skipped_at IS NULL),
    UNIQUE (kind, order_id)
);
CREATE INDEX promotion_notice_mail_due ON promotion_notice_mail (next_attempt_at)
    WHERE accepted_at IS NULL AND skipped_at IS NULL;
