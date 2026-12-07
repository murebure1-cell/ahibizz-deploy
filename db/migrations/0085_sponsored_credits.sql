-- "Sponzorisano" paid with Ahi krediti (the owner's decision of 2026-12-07). The four places of
-- 0054 come back, bought with credits instead of a bank transfer: promotion_order keeps every
-- row, its capacity, cancellation and erasure rules, and gains what a credit-paid row needs.
-- Prices stay in promotion_price; a place costs amount_bam_minor / 10 credits (1 KM = 10).
-- An older row (bank transfer or manual) is read and kept exactly as before.

-- A credit-paid row: how many credits it took, in which billing mode, and the owner's request id
-- that makes switching a place on idempotent. All three or none.
ALTER TABLE promotion_order
  ADD COLUMN paid_credits integer CHECK (paid_credits BETWEEN 1 AND 10000000),
  ADD COLUMN credit_mode text CHECK (credit_mode IN ('test','live')),
  ADD COLUMN request_id uuid,
  ADD CONSTRAINT promotion_order_credit_fields CHECK (
    (paid_credits IS NULL) = (credit_mode IS NULL) AND (paid_credits IS NULL) = (request_id IS NULL)),
  -- Credits are the whole payment: no bank details, transfer amount or statement.
  ADD CONSTRAINT promotion_order_credit_payment CHECK (
    paid_credits IS NULL OR (NOT manual AND bank_details IS NULL AND paid_amount_minor IS NULL
      AND paid_currency IS NULL AND statement_reference IS NULL));
CREATE UNIQUE INDEX promotion_order_request ON promotion_order (owner_id, request_id)
  WHERE request_id IS NOT NULL;

-- 0054's payment and bank-details checks were written without names; they are found by what
-- they say, dropped, and written again with the one exception for credit-paid rows.
DO $$
DECLARE c record; dropped integer := 0;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
    WHERE conrelid = 'promotion_order'::regclass AND contype = 'c'
      AND conname NOT LIKE 'promotion_order_credit%'
      AND (pg_get_constraintdef(oid) LIKE '%paid_amount_minor%' OR pg_get_constraintdef(oid) LIKE '%bank_details%')
  LOOP
    EXECUTE format('ALTER TABLE promotion_order DROP CONSTRAINT %I', c.conname);
    dropped := dropped + 1;
  END LOOP;
  IF dropped <> 2 THEN RAISE EXCEPTION 'promotion_order_checks_unexpected %', dropped; END IF;
  dropped := 0;
  FOR c IN SELECT conname FROM pg_constraint
    WHERE conrelid = 'promotion_scope'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%scope_key = ''*''%'
  LOOP
    EXECUTE format('ALTER TABLE promotion_scope DROP CONSTRAINT %I', c.conname);
    dropped := dropped + 1;
  END LOOP;
  IF dropped <> 1 THEN RAISE EXCEPTION 'promotion_scope_check_unexpected %', dropped; END IF;
END $$;
ALTER TABLE promotion_order
  ADD CONSTRAINT promotion_order_transfer_payment CHECK (paid_credits IS NOT NULL OR
    (manual AND paid_amount_minor IS NULL AND paid_currency IS NULL) OR
    (NOT manual AND ((confirmed_at IS NULL AND paid_amount_minor IS NULL AND paid_currency IS NULL) OR
      (confirmed_at IS NOT NULL AND paid_currency IS NOT NULL AND paid_amount_minor IS NOT NULL AND
        ((paid_currency='BAM' AND paid_amount_minor=amount_bam_minor) OR
         (paid_currency='EUR' AND paid_amount_minor=amount_eur_minor)))))),
  ADD CONSTRAINT promotion_order_bank_details CHECK (manual OR paid_credits IS NOT NULL OR
    (bank_details IS NOT NULL AND jsonb_typeof(bank_details)='object'));
-- A banner bought with credits stands in the city its owner picks (lower(btrim(city))); an
-- older banner keeps the one scope '*'.
ALTER TABLE promotion_scope
  ADD CONSTRAINT promotion_scope_key CHECK (kind IN ('nearby','category','banner') OR scope_key='*');

-- The credit entries of a place point at it: one spend when it is switched on, at most one
-- reversal (UNIQUE (mode, entry_key) of 0084 makes each impossible twice).
ALTER TABLE credit_ledger
  ADD COLUMN promotion_order_id uuid REFERENCES promotion_order(id) ON DELETE RESTRICT,
  ADD CONSTRAINT credit_ledger_promotion CHECK (promotion_order_id IS NULL OR
    (kind = 'spend' AND entry_key = 'spend:promotion:' || promotion_order_id::text) OR
    (kind = 'spend_reversal' AND entry_key = 'reversal:promotion:' || promotion_order_id::text));
CREATE INDEX credit_ledger_promotion ON credit_ledger (promotion_order_id)
  WHERE promotion_order_id IS NOT NULL;

-- 0054's guard with two changes for credit-paid rows: a banner's scope is the city its owner
-- picked, and a banner waiting for the administration (pending) moves its period to the moment
-- of approval, so the owner gets every day paid for. A pending banner holds its place in the
-- capacity while it waits (banner 1, home 6, others 3 per scope, as before).
CREATE OR REPLACE FUNCTION guard_promotion_capacity() RETURNS trigger LANGUAGE plpgsql VOLATILE AS $$
DECLARE cap integer; b directory_business; point timestamptz; fixed text[];
BEGIN
  PERFORM 1 FROM promotion_scope WHERE id=NEW.scope_id FOR UPDATE;
  IF TG_OP='UPDATE' THEN
    fixed := ARRAY['status','confirmed_by','confirmed_at','paid_amount_minor','paid_currency','statement_reference'];
    IF OLD.paid_credits IS NOT NULL AND OLD.status='pending' AND NEW.status='active' THEN
      fixed := fixed || ARRAY['starts_at','ends_at'];
    END IF;
    IF (to_jsonb(NEW)-fixed) IS DISTINCT FROM (to_jsonb(OLD)-fixed) THEN
      RAISE EXCEPTION 'promotion_identity_immutable' USING ERRCODE='23514';
    END IF;
    IF OLD.confirmed_at IS NOT NULL AND
       (NEW.confirmed_by,NEW.confirmed_at,NEW.paid_amount_minor,NEW.paid_currency,NEW.statement_reference)
       IS DISTINCT FROM (OLD.confirmed_by,OLD.confirmed_at,OLD.paid_amount_minor,OLD.paid_currency,OLD.statement_reference) THEN
      RAISE EXCEPTION 'promotion_confirmation_immutable' USING ERRCODE='23514';
    END IF;
    IF OLD.status IN ('cancelled','completed') AND NEW.status<>OLD.status THEN
      RAISE EXCEPTION 'promotion_closed' USING ERRCODE='23514';
    END IF;
  END IF;
  IF NEW.status NOT IN ('pending','active') THEN RETURN NEW; END IF;
  SELECT * INTO b FROM directory_business WHERE id=NEW.business_id;
  IF b.deleted_at IS NOT NULL OR b.status<>'published' OR b.owner_user_id<>NEW.owner_id OR
     NEW.scope_key IS DISTINCT FROM (CASE NEW.kind WHEN 'nearby' THEN lower(btrim(b.city))
       WHEN 'category' THEN b.category_id::text
       WHEN 'banner' THEN CASE WHEN NEW.paid_credits IS NULL THEN '*' ELSE NEW.scope_key END
       ELSE '*' END) THEN
    RAISE EXCEPTION 'promotion_business_unavailable' USING ERRCODE='23514';
  END IF;
  cap:=CASE NEW.kind WHEN 'home' THEN 6 WHEN 'banner' THEN 1 ELSE 3 END;
  FOR point IN SELECT NEW.starts_at UNION SELECT starts_at FROM promotion_order
    WHERE scope_id=NEW.scope_id AND id<>NEW.id AND status IN ('pending','active')
      AND starts_at>NEW.starts_at AND starts_at<NEW.ends_at LOOP
    IF (SELECT count(*) FROM promotion_order WHERE scope_id=NEW.scope_id AND id<>NEW.id
        AND status IN ('pending','active') AND starts_at<=point AND ends_at>point)>=cap THEN
      RAISE EXCEPTION 'promotion_capacity_full' USING ERRCODE='23514';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

-- A credit-paid place that is cancelled before it was ever shown (a banner the administration
-- rejects, or one cancelled by 0054's trigger while it waited) gives all its credits back, once.
-- A place that was already shown (active) and is cancelled because its business left public
-- view or changed owner gives nothing back by itself: the administration may return credits by
-- hand with an 'admin' entry.
CREATE FUNCTION return_unshown_promotion_credits() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO credit_ledger (user_id, mode, kind, delta, entry_key, promotion_order_id)
  SELECT s.user_id, s.mode, 'spend_reversal', -s.delta, 'reversal:promotion:' || NEW.id::text, NEW.id
    FROM credit_ledger s
   WHERE s.promotion_order_id = NEW.id AND s.kind = 'spend'
  ON CONFLICT (mode, entry_key) DO NOTHING;
  RETURN NULL;
END $$;
CREATE TRIGGER promotion_credit_return AFTER UPDATE OF status ON promotion_order
  FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status = 'cancelled' AND NEW.paid_credits IS NOT NULL)
  EXECUTE FUNCTION return_unshown_promotion_credits();
