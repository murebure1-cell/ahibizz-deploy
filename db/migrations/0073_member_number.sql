-- Membership cards (the owner's decision of 2026-12-01, board "Članske kartice"): every account
-- gets a member number that never changes, shown as AB-000128 on the member's own card
-- (src/lib/member-card.ts formats it). Numbers follow the order of joining, so the accounts that
-- already exist get the lowest numbers in the order they were made. The number is not secret,
-- but it is shown only to the member: the public profile's card carries no number.
--
-- Safe on a live database with rows: a new sequence, a new nullable column filled in one UPDATE
-- before it becomes NOT NULL, a default for new rows (better-auth never writes this column) and a
-- guard that refuses any later change of the number.

CREATE SEQUENCE auth_user_member_number_seq AS integer MINVALUE 1;

ALTER TABLE auth_user ADD COLUMN member_number integer;

UPDATE auth_user u
   SET member_number = o.n
  FROM (SELECT id, (row_number() OVER (ORDER BY "createdAt", id))::integer AS n FROM auth_user) o
 WHERE o.id = u.id;

-- The next new account continues after the highest number given above.
SELECT setval('auth_user_member_number_seq',
              COALESCE((SELECT max(member_number) FROM auth_user), 0) + 1, false);

ALTER TABLE auth_user
    ALTER COLUMN member_number SET DEFAULT nextval('auth_user_member_number_seq'),
    ALTER COLUMN member_number SET NOT NULL,
    ADD CONSTRAINT auth_user_member_number_positive CHECK (member_number > 0),
    ADD CONSTRAINT auth_user_member_number_unique UNIQUE (member_number);

ALTER SEQUENCE auth_user_member_number_seq OWNED BY auth_user.member_number;

-- A member number is given once and kept for the life of the account.
CREATE FUNCTION auth_user_member_number_fixed() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.member_number IS DISTINCT FROM OLD.member_number THEN
        RAISE EXCEPTION 'member_number_fixed' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER auth_user_member_number_fixed
    BEFORE UPDATE OF member_number ON auth_user
    FOR EACH ROW EXECUTE FUNCTION auth_user_member_number_fixed();
