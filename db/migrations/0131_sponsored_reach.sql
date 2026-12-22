-- How far a paid place is seen (the owner's decision of 2026-12-22): "Baner na početnoj" and
-- "Prvi u kategoriji" are bought for a city, a country or the whole world, the wider the dearer.
-- "Prvi u blizini" stays tied to the business's own city and "Prvi u pretrazi" to every search.
-- The reach is part of promotion_order.scope_key, so every existing row keeps its meaning, its
-- capacity and its days:
--   banner    <city>            | @country:BA            | @world
--   category  <id>@city:<city>  | <id>@country:BA        | <id>  (everywhere, as until now)
-- (0054's '*' is an old bank-transfer banner; no city name begins with '@' in a place's key.)

-- promotion_price keeps the city price of both, and the one price of the other two places.
CREATE TABLE promotion_reach_price (
  kind text NOT NULL CHECK (kind IN ('banner','category')),
  reach text NOT NULL CHECK (reach IN ('country','world')),
  duration_days integer NOT NULL CHECK (duration_days IN (7,14,30)),
  amount_bam_minor integer NOT NULL CHECK (amount_bam_minor BETWEEN 1 AND 100000000),
  updated_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (kind, reach, duration_days)
);
INSERT INTO promotion_reach_price (kind, reach, duration_days, amount_bam_minor) VALUES
 ('banner','country',7,8000),('banner','country',14,14000),('banner','country',30,24000),
 ('banner','world',7,12000),('banner','world',14,21000),('banner','world',30,36000),
 ('category','country',7,1500),('category','country',14,2700),('category','country',30,4500),
 ('category','world',7,2000),('category','world',14,3600),('category','world',30,6000);

-- Whether a category place's key still fits its business: its category, and its city or country
-- where the place was bought for one.
CREATE FUNCTION promotion_category_scope_fits(scope_key text, category uuid, city text, country text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(scope_key = category::text
    OR scope_key = category::text || '@city:' || lower(btrim(city))
    OR scope_key = category::text || '@country:' || upper(country), false)
$$;

-- 0124's guard with one change: the category's key may carry a city or a country.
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
     NOT coalesce(CASE NEW.kind WHEN 'nearby' THEN NEW.scope_key = lower(btrim(b.city))
       WHEN 'category' THEN promotion_category_scope_fits(NEW.scope_key, b.category_id, b.city, b.country_code)
       WHEN 'banner' THEN NEW.paid_credits IS NOT NULL OR NEW.scope_key = '*'
       ELSE NEW.scope_key = '*' END, false) THEN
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

-- 0054's cancellation with the same change, and a change of country looked at too.
CREATE OR REPLACE FUNCTION cancel_changed_promotions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='directory_business' THEN
    UPDATE promotion_order SET status='cancelled' WHERE business_id=NEW.id
      AND (status='pending' OR (status='active' AND ends_at>clock_timestamp()))
      AND (NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id OR NEW.status<>'published' OR NEW.deleted_at IS NOT NULL
        OR (kind='nearby' AND scope_key IS DISTINCT FROM lower(btrim(NEW.city)))
        OR (kind='category' AND NOT promotion_category_scope_fits(scope_key, NEW.category_id, NEW.city, NEW.country_code)));
  ELSE
    IF NEW.approval<>'approved' OR NOT NEW."emailVerified" OR NEW.role NOT IN ('member','owner') THEN
      UPDATE promotion_order SET status='cancelled' WHERE owner_id=NEW.id
        AND (status='pending' OR (status='active' AND ends_at>clock_timestamp()));
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER promotion_business_changed ON directory_business;
CREATE TRIGGER promotion_business_changed AFTER UPDATE OF owner_user_id,category_id,city,country_code,status,deleted_at
 ON directory_business FOR EACH ROW WHEN (
 NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id OR NEW.category_id IS DISTINCT FROM OLD.category_id OR
 NEW.city IS DISTINCT FROM OLD.city OR NEW.country_code IS DISTINCT FROM OLD.country_code OR
 NEW.status IS DISTINCT FROM OLD.status OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at)
 EXECUTE FUNCTION cancel_changed_promotions();
