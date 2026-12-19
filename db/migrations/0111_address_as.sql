-- How the app addresses the person (owner, 2026-12-19): "brat" or "sestra", asked at sign-up so the
-- welcome reads "Dobro došao" or "Dobro došla". Only wording: it grants, shows and checks nothing,
-- and it does not turn on the options for sisters. Absent means not chosen yet (neutral wording).
ALTER TABLE auth_account_preferences
  ADD COLUMN address_as text CHECK (address_as IN ('brat','sestra'));
