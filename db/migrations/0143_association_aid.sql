-- "Pomoć udruženja" (drawings approved by the owner on 2026-12-31): the association's books of
-- help given to a member and of the instalments that came back. Records only: no money moves
-- through AhiBizz, and there is no interest and no fee, so there is no column for either.
--
-- 1. association_aid: one help given. The plan of instalments is counted from it
--    (src/lib/association-aid.ts), never stored.
-- 2. association_aid_payment: one payment that reached the association.
-- An entry made by mistake is voided and stays, with who voided it; nothing is deleted.
--
-- 0142 is taken by a branch that is not merged yet; the order of the two does not matter.
-- Safe on a live database with rows: both tables are new.

CREATE TABLE association_aid (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
  -- Who received it, as written then: an erased account keeps no name, the debt does.
  member_name text NOT NULL CHECK (char_length(member_name) BETWEEN 1 AND 200),
  amount_minor integer NOT NULL CHECK (amount_minor BETWEEN 100 AND 100000000),
  given_on date NOT NULL,
  instalments smallint NOT NULL CHECK (instalments BETWEEN 1 AND 120),
  first_due date NOT NULL CHECK (first_due >= given_on),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
  recorded_by text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  voided_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
  CHECK ((voided_at IS NULL) = (voided_by IS NULL))
);
CREATE INDEX association_aid_member ON association_aid (user_id, given_on DESC);

CREATE TABLE association_aid_payment (
  id uuid PRIMARY KEY,
  aid_id uuid NOT NULL REFERENCES association_aid(id) ON DELETE RESTRICT,
  amount_minor integer NOT NULL CHECK (amount_minor BETWEEN 1 AND 100000000),
  paid_on date NOT NULL,
  recorded_by text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  voided_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
  CHECK ((voided_at IS NULL) = (voided_by IS NULL))
);
CREATE INDEX association_aid_payment_of ON association_aid_payment (aid_id, paid_on);

-- The administration's private words about a member go with her account, as in 0134; what was
-- given and returned stays, as the payments of a membership do.
CREATE FUNCTION forget_aid_notes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE association_aid SET note='' WHERE user_id=NEW.id AND note<>'';
  RETURN NULL;
END $$;
CREATE TRIGGER auth_user_forget_aid_notes AFTER UPDATE OF erased_at ON auth_user
  FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL)
  EXECUTE FUNCTION forget_aid_notes();
