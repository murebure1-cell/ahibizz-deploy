-- "Istaknuto" on the home (owner decision 2026-12-01): chosen by the administration alone, never
-- by a paid promotion or a package. Like the home banner (0074) it has no price, payment,
-- package, order or owner column and it grants no mark: no identity or Halal badge and no
-- verification. At most three businesses (the wide web mosaic: one large and two small), each
-- in its own place; a business that is deleted leaves the list with it.
CREATE TABLE home_featured (
    business_id uuid PRIMARY KEY REFERENCES directory_business(id) ON DELETE CASCADE,
    position smallint NOT NULL UNIQUE CHECK (position BETWEEN 0 AND 2),
    chosen_by text REFERENCES auth_user(id) ON DELETE SET NULL,
    chosen_at timestamptz NOT NULL DEFAULT now()
);
