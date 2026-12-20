-- Up to five paid banners in one city at once (the owner's decision of 2026-12-19). They take
-- turns on the home's banner beside our own. 0085's guard is written again with that one change:
-- a city's banner scope (credit-paid banners) holds 5 instead of 1. An older banner's one scope
-- '*' keeps 1, home 6 and the others 3, as before.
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
  cap:=CASE NEW.kind WHEN 'home' THEN 6 WHEN 'banner' THEN CASE WHEN NEW.scope_key='*' THEN 1 ELSE 5 END ELSE 3 END;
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
