-- "Šta tražiš u AhiBizzu?" (board Ulazak-trazim, docs: API.md Dio 7, 2026-12-20): what the person
-- said she is here for, any of "services", "job" and "business", kept on the account so another
-- phone or the web knows it. Empty until she answers. It only shapes what the app shows first; it
-- grants and checks nothing. Additive only.
ALTER TABLE auth_account_preferences
  ADD COLUMN seeking text[] NOT NULL DEFAULT '{}'
    CHECK (seeking <@ ARRAY['services','job','business']::text[] AND cardinality(seeking) <= 3);
