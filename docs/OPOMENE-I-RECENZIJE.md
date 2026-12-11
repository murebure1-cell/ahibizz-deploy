# Opomene, inspekcija i recenzije: implementation spec

Status: spec for the build of 2026-11-30, from the owner's decisions of 2026-11-30 and the board
`AdminOpomene.dc.html` ("Opomene, inspekcija i recenzije", 7 + 4 drawn screens). Nothing here is
built yet. Four ordered slices (section 10) each leave `pnpm check` and `pnpm build` green.

Read first: `AGENTS.md`, `docs/DEFINICIJA.md` (where code goes, roles, e-mails), `docs/I18N.md`,
`src/lib/opening.ts` (closed until the opening), `db/migrations/0012`, `0051`, `0065`, `0066`.

## 0. Decisions this spec implements (do not widen them)

Warnings
- Anyone (member or guest) can report a business that breaks the AHI rules
  (`src/lib/community-rules.ts`, `src/lib/about-ahi.ts`).
- The administration sends an inspector unannounced. The inspector visits and sends a finding:
  confirmed or all fine, what was seen, visit date, photos.
- Only the administration gives a warning ("opomena"): business, rule, what was found, evidence,
  source ("Inspektor" or "Administracija").
- Rules (fixed list): Islamski principi, Zabranjeno u ponudi, Standard za meso, Lažna recenzija,
  Netačni podaci, Drugo.
- Warnings are counted per business. The third warning suspends only that business: it disappears
  from search, the map and its own page. The account and its other businesses stay.
- If violations continue, the administration suspends the whole account by a separate manual
  action (account suspension already exists as `auth_user.approval='suspended'`).
- The owner gets an e-mail with rule and description for each warning and for a suspension, and
  sees the warnings on his business in "Moje djelatnosti" with "Piši podršci".
- The inspector is a volunteer personal account that only the administration marks "Inspektor",
  with cities/areas. An inspector receives tasks, never sees who reported, never gives warnings.
- Warnings do not expire.

Reviews
- Anyone can write a review, also a guest without an account: name and surname, visit date,
  stars, a concrete description of at least 40 characters, e-mail (never published).
- A guest's review is published only after the guest confirms through the link e-mailed to them.
- Optional proof (receipt or photo), visible only to the administration. A review whose proof the
  administration has seen and accepted shows "Uz dokaz".
- The business owner can report a review as false (Nismo imali ovog gosta, Netačni podaci, Uvreda,
  Konkurencija), with an explanation and an optional attachment. The review stays visible until
  the administration removes it (with a reason the author sees) or keeps it. The administration
  can also send an inspector when a review reveals a rule breach.

## 1. What exists today (read before building)

| Area | Where | Fact that matters here |
|---|---|---|
| Admin | `auth_user.role='owner'` | The administration is `role='owner'` (the "AhiBizz administracija" account, 0059). `createAccountAccess(auth).authority(client, current, true)` enforces it. The founder is an ordinary member with `founder=true`. |
| Account suspension | `src/server/auth/accounts.ts` `decide()` | Sets `approval`, deletes sessions, writes `auth_account_audit('approval')`, clears `account_approval_email`. No e-mail on suspension today. A suspended account cannot sign in (0002 trigger), so its owner never sees "Moje djelatnosti"; e-mail is the only channel. |
| Directory status | `directory_business.status` in `draft, pending, published, archived` (0004) | Every public surface (search, map, profile, reels, booking, favorites, sitemap, reviews, push, views, messaging) filters `status='published'` and owner `approval='approved'` (`publicBusinessWhere` in `src/server/directory/read-service.ts`; ~25 call sites). Owner `publish()` moves draft to pending (member) or published (admin); `moderate()` is admin. Removal (0031) keeps the row with `deleted_at`. |
| Reviews | 0012, 0065, `src/server/reviews/*`, `src/lib/reviews.ts`, `src/components/reviews/*` | One review per member and business, `author_user_id NOT NULL`, trigger `business_review_validate_change`, admin hide/restore with reason in `business_review_event`. Visibility SQL lives in `src/server/reviews/projection.ts` and uses an inner `JOIN auth_user a ON a.id=r.author_user_id` in: `reviews/service.ts` (list, moderationList), `projection.ts` (`businessReviewsProjection`), `support-requests.ts` (review target), `review-replies.ts` (`visibleReview`). |
| Content reports | `support_request` (0025, 0045, 0050), `/prijavi-sadrzaj`, `/administracija/zahtjevi` | Members only. Subjects `deletion, person, business, review, conversation, help, reel`. |
| Guest submissions | `src/server/investment/*` (0067) | Pattern for a form without account: exact-origin JSON, `readFlatJson`, attempt counters in `auth_attempt_limit` keyed by HMAC (address, sender via ingress header, everyone per day), advisory lock on repeat. Copy it. |
| Images | `src/server/media/normalize-image.ts` | `normalizeRasterImage(bytes, {width, height, fit, withoutEnlargement})` accepts static JPEG/PNG/WebP up to 4 MB, returns WebP up to 1 MB. Stored as `bytea` with `mime='image/webp'`. Raw-body upload reader: `readImageBytes` in `src/server/business-media-http.ts`. |
| Mail | `src/server/auth/mail.ts` (`Outgoing` union, `mailKinds`, `messageIdentity`, `emailContent`), `src/server/mail/layout.ts` (`renderAhiEmail`), `src/server/mail/examples.ts` (admin preview list at `/administracija/emailovi`) | Durable queue pattern with lease and backoff: `src/server/auth/approval-email.ts` + `approval-worker.ts`, started in `src/instrumentation.ts`. E-mails are Bosnian only (docs/I18N.md). |
| Erasure | `erase_account_content(subject_user, previous_email)`, last defined in 0066 | Every new table holding a person's data must be handled there. Redefine it with `CREATE OR REPLACE` by copying the 0066 body verbatim and appending; never edit 0066. |
| Opening | `requireOpen()` first statement in every page under `app/(public)`, `app/(viewer)`; `/api` is not gated | New guest-facing API endpoints refuse while `currentOpening().closed` (section 5.6). |

## 2. Shared vocabulary (`src/lib/moderation.ts`, new)

```ts
export const moderationRules = {
  islamic_principles: msg("Islamski principi"),
  forbidden_offer: msg("Zabranjeno u ponudi"),
  meat_standard: msg("Standard za meso"),
  false_review: msg("Lažna recenzija"),
  inaccurate_data: msg("Netačni podaci"),
  other: msg("Drugo"),
} as const;
export type ModerationRule = keyof typeof moderationRules;
export const warningLimit = 3; // the third warning suspends the business
export const findingKinds = { confirmed: msg("Prekršaj potvrđen"), all_fine: msg("Sve u redu") } as const;
export const warningSources = { inspector: msg("Inspektor"), administration: msg("Administracija") } as const;
```

`src/lib/reviews.ts` gains (slice 4):

```ts
export const reviewReportReasons = {
  no_such_guest: msg("Nismo imali ovog gosta"),
  inaccurate: msg("Netačni podaci"),
  insult: msg("Uvreda"),
  competitor: msg("Konkurencija"),
} as const;
```

The same Bosnian text ("Netačni podaci") is one catalog key; it is translated once.

## 3. Migration 0071 `0071_warnings_and_inspection.sql` (slice 1)

Safe on a live database with rows: only new tables, nullable columns without defaults on
`directory_business`, CHECKs that every existing row already satisfies, one constraint swap on
`support_request` (same pattern as 0050), and `CREATE OR REPLACE FUNCTION`. Header comment in
English explaining the owner's decision, like 0067.

### 3.1 Inspectors

```sql
CREATE TABLE inspector (
  user_id text PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE,
  marked_by text REFERENCES auth_user(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE inspector_area (
  user_id text NOT NULL REFERENCES inspector(user_id) ON DELETE CASCADE,
  area text NOT NULL CHECK (char_length(area) BETWEEN 2 AND 60 AND area = btrim(area)),
  PRIMARY KEY (user_id, area)
);
CREATE UNIQUE INDEX inspector_area_once ON inspector_area (user_id, lower(area));
```

Trigger `inspector_account_guard` BEFORE INSERT ON inspector: the account must exist with
`role='member' AND account_kind='personal' AND erased_at IS NULL`, else
`RAISE EXCEPTION 'inspector_account_invalid' USING ERRCODE='23514'`. (Approval and confirmed
e-mail are checked by the server at marking and at every task assignment, not frozen here.)
The service keeps 1 to 10 areas per inspector.

### 3.2 Reports of a business (anyone)

```sql
CREATE TABLE business_report (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE RESTRICT,
  rule text NOT NULL CHECK (rule IN ('islamic_principles','forbidden_offer','meat_standard',
                                     'false_review','inaccurate_data','other')),
  details text NOT NULL CHECK (char_length(details) BETWEEN 20 AND 1000 AND details = btrim(details)),
  -- The member who reported; NULL for a guest and after the reporter's account is erased.
  reporter_user_id text REFERENCES auth_user(id) ON DELETE SET NULL,
  from_guest boolean NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','inspecting','warned','dismissed')),
  decided_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT from_guest OR reporter_user_id IS NULL),
  CHECK ((status IN ('warned','dismissed')) = (decided_at IS NOT NULL AND decided_by IS NOT NULL))
);
CREATE INDEX business_report_status ON business_report (status, created_at, id);
CREATE INDEX business_report_business ON business_report (business_id, created_at DESC);
CREATE UNIQUE INDEX business_report_member_open ON business_report (business_id, reporter_user_id)
  WHERE reporter_user_id IS NOT NULL AND status IN ('open','inspecting');
```

No guest e-mail or name is stored: a guest report is anonymous by design (less personal data,
the inspector cannot learn the reporter anyway). Abuse is bounded by attempt counters (5.6).

### 3.3 Inspections

```sql
CREATE TABLE inspection (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL UNIQUE,               -- the admin's idempotency key
  business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE RESTRICT,
  report_id uuid REFERENCES business_report(id) ON DELETE RESTRICT,
  inspector_user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
  rule text NOT NULL CHECK (rule IN (...same six...)),
  -- The task as the administration wrote it; never the reporter's identity.
  brief text NOT NULL CHECK (char_length(brief) BETWEEN 10 AND 600 AND brief = btrim(brief)),
  status text NOT NULL DEFAULT 'assigned'
    CHECK (status IN ('assigned','reported','warned','closed','cancelled')),
  assigned_by text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  finding text CHECK (finding IN ('confirmed','all_fine')),
  observed text CHECK (char_length(observed) BETWEEN 10 AND 1000 AND observed = btrim(observed)),
  visited_on date,
  reported_at timestamptz,
  decided_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
  decided_at timestamptz,
  CHECK (status NOT IN ('assigned','cancelled')
         OR (finding IS NULL AND observed IS NULL AND visited_on IS NULL AND reported_at IS NULL)),
  CHECK (status NOT IN ('reported','warned','closed')
         OR (finding IS NOT NULL AND observed IS NOT NULL AND visited_on IS NOT NULL AND reported_at IS NOT NULL)),
  CHECK ((status IN ('warned','closed','cancelled')) = (decided_at IS NOT NULL AND decided_by IS NOT NULL)),
  CHECK (status <> 'warned' OR finding = 'confirmed')
  -- No CHECK comparing visited_on with assigned_at: timestamptz::date depends on the session
  -- time zone and is not allowed in a CHECK. The server checks the visit day (5.2).
);
CREATE INDEX inspection_inspector ON inspection (inspector_user_id, status, assigned_at DESC);
CREATE INDEX inspection_status ON inspection (status, assigned_at, id);
CREATE UNIQUE INDEX inspection_report_active ON inspection (report_id)
  WHERE report_id IS NOT NULL AND status IN ('assigned','reported');
CREATE TABLE inspection_image (
  inspection_id uuid NOT NULL REFERENCES inspection(id) ON DELETE CASCADE,
  slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 4),
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
  mime text NOT NULL CHECK (mime = 'image/webp'),
  width integer NOT NULL CHECK (width BETWEEN 1 AND 1600),
  height integer NOT NULL CHECK (height BETWEEN 1 AND 1200),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (inspection_id, slot)
);
```

An `assigned` or `cancelled` row has none of the four finding columns; a `reported`, `warned` or
`closed` row has all four. Prove the set on the probe database with one row per state.

Trigger `inspection_guard` BEFORE INSERT OR UPDATE ON inspection:
- INSERT: `inspector_user_id` has a row in `inspector`; it is not the business's
  `owner_user_id`; the business has `deleted_at IS NULL`; if `report_id` is set, the report's
  `business_id` equals `NEW.business_id`. Else `RAISE 'inspection_invalid'`.
- UPDATE: `id, request_id, business_id, report_id, inspector_user_id, rule, brief, assigned_by,
  assigned_at` never change; allowed status moves only `assigned→reported`, `assigned→cancelled`,
  `reported→warned`, `reported→closed`. Else `RAISE 'inspection_invalid_change'`.

Trigger on `inspection_image` BEFORE INSERT OR UPDATE OR DELETE: the parent inspection must be
`assigned` (photos are fixed once the finding is sent).

### 3.4 Warnings

```sql
CREATE TABLE business_warning (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL UNIQUE,
  business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE RESTRICT,
  -- The owner when the warning was given; mail and the owner's view use it.
  owner_user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
  sequence smallint NOT NULL CHECK (sequence BETWEEN 1 AND 3),
  rule text NOT NULL CHECK (rule IN (...same six...)),
  finding text NOT NULL CHECK (char_length(finding) BETWEEN 10 AND 1000 AND finding = btrim(finding)),
  source text NOT NULL CHECK (source IN ('inspector','administration')),
  inspection_id uuid UNIQUE REFERENCES inspection(id) ON DELETE RESTRICT,
  report_id uuid REFERENCES business_report(id) ON DELETE RESTRICT,
  issued_by text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
  issued_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, sequence),
  CHECK ((source = 'inspector') = (inspection_id IS NOT NULL))
);
CREATE INDEX business_warning_owner ON business_warning (owner_user_id, business_id, sequence);
CREATE TABLE business_warning_image (... same shape as inspection_image, FK warning_id ON DELETE CASCADE ...);
```

`sequence BETWEEN 1 AND 3` is an invariant: a suspended business takes no further warning, and
nothing lifts a suspension yet (section 9). Warnings and their images are never updated or
deleted: trigger `business_warning_immutable` BEFORE UPDATE OR DELETE raises
`'business_warning_immutable'` (same as `protect_erased_account`).

Trigger `business_warning_guard` BEFORE INSERT ON business_warning (takes the business row lock
`FOR UPDATE` itself, so concurrent warnings serialize even if a caller forgot):
- the business exists, `deleted_at IS NULL`, `suspended_at IS NULL`, and
  `owner_user_id = NEW.owner_user_id`;
- `NEW.sequence = 1 + (SELECT count(*) FROM business_warning WHERE business_id = NEW.business_id)`;
- if `inspection_id` is set: that inspection is for the same business, `status='reported'`,
  `finding='confirmed'`.
Else `RAISE 'business_warning_invalid'`.

Trigger `business_warning_suspends` AFTER INSERT ON business_warning FOR EACH ROW WHEN
(NEW.sequence = 3): inserts `business_suspension(... 'suspend', NEW.id, previous_status ...)` and
runs `UPDATE directory_business SET suspended_at = clock_timestamp(), suspended_by = NEW.issued_by,
status = CASE WHEN status = 'archived' THEN 'archived' ELSE 'draft' END, editorial_revision = NULL,
version = version + 1, updated_at = now() WHERE id = NEW.business_id`. The database therefore
guarantees: third warning ⇒ suspended, in the same transaction.

### 3.5 Business suspension

```sql
ALTER TABLE directory_business
  ADD COLUMN suspended_at timestamptz,
  ADD COLUMN suspended_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
  ADD CONSTRAINT directory_business_suspension_record
    CHECK ((suspended_at IS NULL) = (suspended_by IS NULL)),
  -- A suspended business is never pending or published: every public surface already filters
  -- status='published', so it is hidden everywhere without touching those queries.
  ADD CONSTRAINT directory_business_suspended_hidden
    CHECK (suspended_at IS NULL OR status IN ('draft','archived'));
CREATE TABLE business_suspension (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE RESTRICT,
  warning_id uuid NOT NULL UNIQUE REFERENCES business_warning(id) ON DELETE RESTRICT,
  previous_status text NOT NULL CHECK (previous_status IN ('draft','pending','published','archived')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX directory_business_suspended ON directory_business (suspended_at) WHERE suspended_at IS NOT NULL;
```

Why `status='draft'` and not a fifth status: every existing public query, booking, reel, ad and
favorite already requires `published`, and owner/admin code already knows `draft`. A new status
would have to be taught to every TypeScript union and switch. The CHECK makes `publish()`,
`moderate('published')` and `approve-changes` fail at the database even if a server check is
missed. Existing guards still apply: `guard_removed_directory_business` (0031/0051) is unaffected
because a removed row is never suspended afterwards (warning guard refuses `deleted_at`), and the
owner may still remove a suspended business (status `archived` is allowed by the CHECK).

`previous_status` is kept for a future, separately decided "lift" (section 9).

### 3.6 Account suspension record

```sql
CREATE TABLE account_suspension (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL UNIQUE,
  user_id text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 1000 AND reason = btrim(reason)),
  suspended_by text NOT NULL REFERENCES auth_user(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_suspension_user ON account_suspension (user_id, created_at DESC);
```

The approval change itself stays the existing one (`auth_user.approval`, `auth_account_audit`).

### 3.7 Mail queue

```sql
CREATE TABLE moderation_mail (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('warning','business-suspension','account-suspension','inspection-task')),
  recipient_user_id text REFERENCES auth_user(id) ON DELETE CASCADE,
  warning_id uuid REFERENCES business_warning(id) ON DELETE CASCADE,
  inspection_id uuid REFERENCES inspection(id) ON DELETE CASCADE,
  account_suspension_id uuid REFERENCES account_suspension(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  failures integer NOT NULL DEFAULT 0 CHECK (failures BETWEEN 0 AND 12),
  claim_id uuid,
  accepted_at timestamptz,
  CHECK (recipient_user_id IS NOT NULL),           -- relaxed in 0072 for guest mail
  CHECK ((kind IN ('warning','business-suspension')) = (warning_id IS NOT NULL)),
  CHECK ((kind = 'inspection-task') = (inspection_id IS NOT NULL)),
  CHECK ((kind = 'account-suspension') = (account_suspension_id IS NOT NULL))
);
CREATE INDEX moderation_mail_due ON moderation_mail (next_attempt_at) WHERE accepted_at IS NULL;
CREATE UNIQUE INDEX moderation_mail_once ON moderation_mail
  (kind, COALESCE(warning_id, inspection_id, account_suspension_id));
```

Name the CHECKs explicitly (`moderation_mail_kind_check`, `moderation_mail_recipient_check`,
`moderation_mail_refs_check` as one CHECK) so 0072 can drop and re-add them by name.

### 3.8 Support subject "warning" (owner's "Piši podršci")

```sql
ALTER TABLE support_request
  DROP CONSTRAINT support_request_subject_check,
  ADD CONSTRAINT support_request_subject_check
    CHECK (subject IN ('deletion','person','business','review','conversation','help','reel','warning'));
```

### 3.9 Erasure

`CREATE OR REPLACE FUNCTION erase_account_content(subject_user text, previous_email text)`: the
0066 body verbatim, then append:

```sql
  DELETE FROM moderation_mail WHERE recipient_user_id=subject_user;
  DELETE FROM inspector WHERE user_id=subject_user;          -- areas cascade
  UPDATE business_report SET reporter_user_id=NULL WHERE reporter_user_id=subject_user;
```

Warnings, inspections, suspensions and account_suspension rows are records of decisions about a
business and stay (DEFINICIJA §7: decision history is kept); the business itself becomes
"Uklonjena djelatnost" through the existing path.

## 4. Migration 0072 `0072_review_trust.sql` (slice 3; slice 4 uses its report tables)

### 4.1 Guest authors, visit date, length

```sql
ALTER TABLE business_review
  ALTER COLUMN author_user_id DROP NOT NULL,
  ADD COLUMN guest_name text CHECK (guest_name IS NULL OR
    (char_length(guest_name) BETWEEN 3 AND 80 AND guest_name = btrim(guest_name))),
  ADD COLUMN guest_email text CHECK (guest_email IS NULL OR
    (char_length(guest_email) BETWEEN 6 AND 254 AND guest_email = lower(guest_email))),
  ADD COLUMN guest_confirmed_at timestamptz,
  ADD COLUMN visit_date date,
  ADD CONSTRAINT business_review_author_kind CHECK (
    (author_user_id IS NOT NULL AND guest_name IS NULL AND guest_email IS NULL AND guest_confirmed_at IS NULL)
    OR (author_user_id IS NULL AND guest_name IS NOT NULL AND guest_email IS NOT NULL));
CREATE UNIQUE INDEX business_review_guest_once ON business_review (business_id, guest_email)
  WHERE author_user_id IS NULL;
CREATE INDEX business_review_guest_unconfirmed ON business_review (created_at)
  WHERE author_user_id IS NULL AND guest_confirmed_at IS NULL;
```

Existing rows keep `visit_date NULL` and their text; the 40-character minimum and the visit date
are enforced by the trigger only on insert and when the text changes, never by a table CHECK
(a CHECK would also fire on the withdraw/hide update of an old short review).

Replace `business_review_validate_change()` (CREATE OR REPLACE; the trigger stays):
- INSERT: `version=1`, not withdrawn/hidden, `guest_confirmed_at IS NULL`,
  `char_length(body) >= 40`, `visit_date IS NOT NULL AND visit_date <= current_date + 1`.
- UPDATE: `id, business_id, author_user_id, guest_name, guest_email, created_at` unchanged
  (use `IS DISTINCT FROM`, author may be NULL); `version = OLD.version + 1`;
  `guest_confirmed_at` may only go from NULL to a value; when `body` changes:
  `char_length(NEW.body) >= 40` and `NEW.visit_date IS NOT NULL`; `visit_date` may change only
  together with a member's save (rating/body/withdrawn change).
- Self review, as before for members; for a guest:
  `lower(NEW.guest_email) = (SELECT lower(u.email) FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id WHERE b.id=NEW.business_id)` raises `'review_self_review'`.
- Error codes keep `23514`; new message names: `review_too_short`, `review_visit_date_required`.

### 4.2 Guest confirmation link (tokens apart from the review row, so the review's version is not bumped)

```sql
CREATE TABLE business_review_guest_link (
  review_id uuid PRIMARY KEY REFERENCES business_review(id) ON DELETE CASCADE,
  token_hash text CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  token_expires_at timestamptz,
  upload_hash text CHECK (upload_hash ~ '^[a-f0-9]{64}$'),
  upload_expires_at timestamptz,
  CHECK ((token_hash IS NULL) = (token_expires_at IS NULL)),
  CHECK ((upload_hash IS NULL) = (upload_expires_at IS NULL))
);
CREATE UNIQUE INDEX business_review_guest_token ON business_review_guest_link (token_hash) WHERE token_hash IS NOT NULL;
CREATE UNIQUE INDEX business_review_guest_upload ON business_review_guest_link (upload_hash) WHERE upload_hash IS NOT NULL;
```

Only SHA-256 hashes are stored. The confirmation token is created by the mail worker at send time
(section 6), so no raw token is ever at rest.

### 4.3 Proof

```sql
CREATE TABLE business_review_proof (
  review_id uuid PRIMARY KEY REFERENCES business_review(id) ON DELETE CASCADE,
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 1048576),
  mime text NOT NULL CHECK (mime = 'image/webp'),
  width integer NOT NULL CHECK (width BETWEEN 1 AND 1600),
  height integer NOT NULL CHECK (height BETWEEN 1 AND 1200),
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  decision text CHECK (decision IN ('accepted','rejected')),
  decided_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
  decided_at timestamptz,
  CHECK ((decision IS NULL) = (decided_at IS NULL) AND (decision IS NULL) = (decided_by IS NULL))
);
```

"Uz dokaz" ⇔ `EXISTS (SELECT 1 FROM business_review_proof p WHERE p.review_id=r.id AND p.decision='accepted')`.
Replacing a proof (author, before a decision) is an UPDATE of `bytes, width, height, uploaded_at`;
a trigger refuses any change of bytes once `decision IS NOT NULL`.

### 4.4 Owner's report of a review (used by slice 4)

```sql
CREATE TABLE business_review_report (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL UNIQUE,
  review_id uuid NOT NULL REFERENCES business_review(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES directory_business(id) ON DELETE RESTRICT,
  reporter_user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('no_such_guest','inaccurate','insult','competitor')),
  explanation text NOT NULL CHECK (char_length(explanation) BETWEEN 10 AND 800 AND explanation = btrim(explanation)),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','inspecting','removed','kept')),
  decided_by text REFERENCES auth_user(id) ON DELETE RESTRICT,
  decided_at timestamptz,
  -- For 'removed': the reason the review's author sees. For 'kept': an optional note.
  decision_note text CHECK (char_length(decision_note) BETWEEN 2 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status IN ('removed','kept')) = (decided_at IS NOT NULL AND decided_by IS NOT NULL)),
  CHECK (status <> 'removed' OR decision_note IS NOT NULL)
);
CREATE UNIQUE INDEX business_review_report_active ON business_review_report (review_id)
  WHERE status IN ('open','inspecting');
CREATE INDEX business_review_report_status ON business_review_report (status, created_at, id);
CREATE TABLE business_review_report_image (
  report_id uuid PRIMARY KEY REFERENCES business_review_report(id) ON DELETE CASCADE,
  ... same image columns as business_review_proof without decision ...
);
ALTER TABLE inspection
  ADD COLUMN review_report_id uuid REFERENCES business_review_report(id) ON DELETE SET NULL,
  ADD CONSTRAINT inspection_one_source CHECK (report_id IS NULL OR review_report_id IS NULL);
```

`inspection_guard` is replaced (CREATE OR REPLACE) to also accept `review_report_id` (its
`business_id` must match) and to keep it immutable.

### 4.5 Mail queue for reviews

```sql
ALTER TABLE moderation_mail
  ADD COLUMN recipient_email text CHECK (recipient_email IS NULL OR
    (char_length(recipient_email) BETWEEN 6 AND 254 AND recipient_email = lower(recipient_email))),
  ADD COLUMN review_id uuid REFERENCES business_review(id) ON DELETE CASCADE,
  DROP CONSTRAINT moderation_mail_kind_check, ADD CONSTRAINT moderation_mail_kind_check CHECK (kind IN
    ('warning','business-suspension','account-suspension','inspection-task','review-confirmation','review-removed')),
  DROP CONSTRAINT moderation_mail_recipient_check, ADD CONSTRAINT moderation_mail_recipient_check CHECK (
    (recipient_user_id IS NULL) <> (recipient_email IS NULL)
    AND (recipient_email IS NULL OR kind IN ('review-confirmation','review-removed'))),
  DROP CONSTRAINT moderation_mail_refs_check, ADD CONSTRAINT moderation_mail_refs_check CHECK (...previous three...
    AND (kind IN ('review-confirmation','review-removed')) = (review_id IS NOT NULL));
DROP INDEX moderation_mail_once;
CREATE UNIQUE INDEX moderation_mail_once ON moderation_mail
  (kind, COALESCE(warning_id, inspection_id, account_suspension_id, review_id))
  WHERE kind <> 'review-removed';     -- a review can be removed, restored and removed again
```

### 4.6 Erasure

`erase_account_content`: the 0071 body verbatim, plus, **before** the existing
`DELETE FROM business_review WHERE author_user_id=subject_user`:

```sql
  DELETE FROM business_review_report WHERE reporter_user_id=subject_user;
```

Proof, guest link, reports on the author's reviews and their mails go by `ON DELETE CASCADE`
with the review; `inspection.review_report_id` becomes NULL. Guest reviews belong to no account:
the administration deletes one on request (5.9).

## 5. Server

Layout per DEFINICIJA §3: `src/lib/moderation.ts` (types, paths, readers, client API),
`src/server/moderation/` (`service.ts` admin, `inspection.ts` inspector, `reports.ts` public,
`own.ts` owner, `mail.ts` content + queue, `mail-worker.ts`, `validation.ts`),
`src/server/moderation-http.ts`, routes in `src/app/api/...`. Every write runs in one
`READ COMMITTED` transaction with `lock_timeout 1s`, `statement_timeout 2s`, re-reads role and
ownership inside it (`createAccountAccess(auth).authority(client, current, owner?)`), locks the
business row `FOR UPDATE`, and maps database exceptions to a 4xx code only through known message
names; anything else is 503 `MODERATION_UNAVAILABLE`. JSON writes require the exact origin,
`application/json`, flat known keys, and (for admin writes) the `X-AhiBizz-Account-ID` header.
Image writes take a raw body like business media (`image/jpeg|png|webp`, ≤ 4 MB) and normalize
with `normalizeRasterImage(bytes, {width:1600, height:1200, fit:"inside", withoutEnlargement:true})`.
Images are served only to the administration with `Cache-Control: private, no-store` and
`X-Content-Type-Options: nosniff`. No handler logs a name, e-mail, phone or free text.

### 5.1 Administration (`role='owner'`), prefix `/api/admin/moderation`

| Method + path | Body | Effect / errors |
|---|---|---|
| `GET /queue?state=open\|resolved&page=n` | | Screen 4. Open: reports `open`, inspections `assigned` (as "Inspektor poslan") and `reported`; resolved: `warned/dismissed` reports and `warned/closed/cancelled` inspections. 30 per page, oldest first for open, newest first for resolved. Items carry business title and city; a member report carries the reporter's name for the administration only. |
| `POST /reports/{id}/dismiss` | `{}` | `open` → `dismissed`. 409 `REPORT_CHANGED` otherwise. |
| `GET /inspectors?city=` | | Active inspectors with areas, those whose area matches the business city (case-insensitive) first. |
| `POST /inspections` | `{businessId, reportId?, rule, brief, inspectorId, idempotencyKey}` | Inspector must be marked, `approval='approved'`, e-mail confirmed, not the owner. With `reportId`: report `open` → `inspecting`. Queues mail `inspection-task`. Idempotent on `request_id`. 409 `INSPECTOR_UNAVAILABLE`, `REPORT_CHANGED`, `BUSINESS_SUSPENDED`. |
| `POST /inspections/{id}/cancel` | `{}` | `assigned` → `cancelled`; its report back to `open`. |
| `POST /inspections/{id}/close` | `{}` | `reported` → `closed` (no warning); its report → `dismissed`. |
| `GET /accounts/{userId}` | | Screen 1: name, initials, approval, and every non-removed business of the account with `count`, `suspended`, warnings `[{id, sequence, rule, finding, source, issuedAt}]`. |
| `POST /warnings` | `{businessId, rule, finding, source, inspectionId?, reportId?, confirmSuspension?, idempotencyKey}` | Screens 2 and 3. Locks the business; refuses a removed (404) or suspended business (409 `BUSINESS_SUSPENDED`) or one owned by an administration account (403). If this would be warning 3 and `confirmSuspension !== true`: 409 `SUSPENSION_CONFIRMATION_REQUIRED` with `{sequence:3}` and nothing written. Inserts with `sequence = count+1` (the trigger checks and suspends at 3). `source='inspector'` needs `inspectionId` of a `reported`/`confirmed` inspection, which becomes `warned` (its report too) by an UPDATE after the warning insert (the warning guard requires `reported` at insert time). A `reportId` without inspection becomes `warned`. Queues `warning` (sequence 1–2) or `business-suspension` (sequence 3). Returns `{id, sequence, suspended}`. |
| `PUT /warnings/{id}/images/{slot}` | raw image | Slots 1–4, only within 24 h of `issued_at` and only by the administration. Insert only (warnings are immutable; upload before the warning is not possible). |
| `GET /images/{inspection\|warning}/{id}/{slot}` | | WebP. |
| `POST /accounts/{userId}/suspend` | `{reason, idempotencyKey}` | Separate manual action on screen 1. Target not `role='owner'`, not the actor, not erased, `approval='approved'` (409 `APPROVAL_CONFLICT`). Runs the existing suspension branch of `accounts.decide()` (extract it into an exported helper `suspendAccountInTransaction(client, actor, target)` in `src/server/auth/accounts.ts` and use it from both places), inserts `account_suspension`, queues `account-suspension`. |
| `GET /inspectors/list`, `PUT /inspectors/{userId}` | `{areas: string[]}` (1–10, 2–60 chars, deduplicated case-insensitively) | Screen 7. Marks or updates. Target must be an approved, confirmed, personal member (`inspector_account_invalid` → 409 `INSPECTOR_ACCOUNT_INVALID`). |
| `DELETE /inspectors/{userId}` | | Removes the mark; its `assigned` inspections become `cancelled` and their reports `open`, in the same transaction. |

### 5.2 Inspector, prefix `/api/inspection`

Authority: an approved, confirmed account with a row in `inspector`; otherwise 403
`INSPECTOR_REQUIRED`. An inspector reads only his own inspections.

| Method + path | Effect |
|---|---|
| `GET /tasks` | Own inspections `assigned` (open) and the last 20 `reported/warned/closed`. Fields: id, business title, address line, city, rule, brief, status, assignedAt, finding fields if sent. Never `report_id`, reporter, warnings or other inspectors. |
| `GET /tasks/{id}` | One of the above. Cancelled ones answer 404. |
| `PUT /tasks/{id}/images/{slot}` and `DELETE` | While `assigned`. Slots 1–4. |
| `POST /tasks/{id}/finding` | `{finding:'confirmed'\|'all_fine', observed, visitedOn:'YYYY-MM-DD'}`. `visitedOn` not after today in `Europe/Sarajevo` and not before the assignment day. `assigned` → `reported`. Idempotent: the same finding again answers ok; a different one 409 `TASK_CHANGED`. |

### 5.3 Owner, `GET /api/moderation/own`

For the signed-in member's own non-removed businesses: `[{businessId, title, suspended, count,
warnings:[{id, sequence, rule, finding, issuedAt, checkedOn|null}]}]` where `checkedOn` is the
inspection's `visited_on` for `source='inspector'`. Never images, inspector, reporter or report.

### 5.4 Directory changes (slice 1)

- `DirectoryBusiness` gains `suspended?: true` (owner and admin DTOs only, never public): add
  `suspended_at IS NOT NULL AS suspended` to `columns` in `read-service.ts` and the client reader
  in `src/lib/directory-client.ts`.
- `publish()`, `moderate()` (`published`, `approve-changes`) answer 409 `BUSINESS_SUSPENDED` for a
  suspended business before writing. `update()` and `updateDetails()` of a suspended draft are
  allowed (the owner may correct it); `archive`, `remove`, ownership transfer unchanged.
- `recover()` of an archived suspended business returns it to `draft` and it stays suspended.
- Add a test that every public query still hides it: an integration case that suspends a published
  business and checks `listPublic`, `readPublic`, map points, `homeNewest`, reels list, booking
  offer, reviews list (404), sitemap query and `public-person-businesses`.

### 5.5 Support subject "warning"

`supportSubjects.warning = msg("Opomena")` in `src/lib/support-requests.ts`;
`reportTargetQueries.warning = SELECT 1 FROM business_warning w JOIN directory_business b ON b.id=w.business_id WHERE w.id=$1 AND b.owner_user_id=$2`
(called with `[reference, actor.id]` like `conversation`). The owner's "Piši podršci" is
`reportUrl("warning", warningId)`. `/administracija/zahtjevi` shows it with a link to
`/administracija/opomene/opomena/{id}`, a server page that looks up the owner and redirects to the
account screen.

### 5.6 Public report of a business, `POST /api/moderation/reports`

`{businessId, rule, details}`. Open to everyone; reads the session if present (then
`reporter_user_id` is set, `from_guest=false`, at most 10 a day per account, one open per business
per account: a repeat answers `sent`). Without a session: `from_guest=true`, attempt counters in
`auth_attempt_limit` exactly like `investment/applications.ts`: per sender (ingress header, HMAC)
5 an hour, everyone 100 stored per day. The business must satisfy `publicBusinessWhere`, else 404
`REPORT_TARGET_UNAVAILABLE`. While `currentOpening().closed` the endpoint answers 503
`APP_CLOSED` and stores nothing. No e-mail. Answer `{sent:true}`.

### 5.7 Reviews (slice 3)

`src/server/reviews/projection.ts`:

```ts
export const reviewAuthorEligibility = `((r.author_user_id IS NULL AND r.guest_confirmed_at IS NOT NULL)
  OR (a.approval='approved' AND a."emailVerified"=true AND a.role IN ('member','owner')))`;
export const reviewVisibility = `NOT r.withdrawn AND NOT r.hidden
  AND r.author_user_id IS DISTINCT FROM b.owner_user_id AND ${reviewAuthorEligibility}`;
```

Every query using them switches to `LEFT JOIN auth_user a ON a.id=r.author_user_id` (service list
and moderationList, `businessReviewsProjection`, `support-requests.ts` review target,
`review-replies.ts` `visibleReview`). `account-badges.ts` and `account-export.ts` count/export
only the member's own reviews and keep their inner join.

`PublicReview` gains `visitDate: string | null` and `withProof: boolean`; a guest author is
`{id:null, name:guest_name, photoVersion:null}`. Members keep today's privacy rule
("Korisnik AhiBizza" when the profile is private).

| Method + path | Who | Effect |
|---|---|---|
| `PUT /api/reviews/businesses/{id}/own` | member | Existing save plus required `visitDate` and text ≥ 40 after trim (400 `REVIEW_TOO_SHORT`, `VISIT_DATE_INVALID`). Visit date: a real date, not after today in `Europe/Sarajevo`, not before 2020-01-01. |
| `POST /api/reviews/businesses/{id}/guest` | anyone, no session read | `{name, email, rating, text, visitDate}`; name 3–80 with at least two words; e-mail as in investment. Refused while the app is closed (503 `APP_CLOSED`). Counters: per address HMAC 3 a day, per sender 10 an hour, everyone 200 stored a day. Business must be review-eligible. If a guest review for (business, e-mail) exists or the e-mail is the owner's, store nothing and answer `{sent:true}` (no enumeration; for an unconfirmed existing row the one `review-confirmation` queue row is reset — `accepted_at=NULL, failures=0, next_attempt_at=now()` — at most once every 10 minutes, never a second row, see `moderation_mail_once`). Else insert the review (`author_user_id NULL`), a `business_review_guest_link` with a fresh upload token (30 min), and `moderation_mail('review-confirmation', recipient_email, review_id)`. Answer `{sent:true, uploadToken}` (`uploadToken` only when a row was made; the client keeps it in memory). |
| `PUT /api/reviews/proof` | author | Raw image. Member: header-free, session; query `review={id}`, own review, proof not yet decided. Guest: header `X-AhiBizz-Upload-Token`, matched by hash and expiry; the hash is cleared after one successful upload. |
| `POST /api/reviews/guest/confirm` | anyone | `{token}` from the page; hash lookup, not expired → `guest_confirmed_at = now()`, link row deleted, `{confirmed:true, businessId}`. Expired or unknown: 410 `LINK_EXPIRED`. Repeat after success: 410 as well (the page then says to check the business page). Counter per sender. |
| `GET /api/reviews/admin?page=` | admin | Existing list plus `guest: {confirmed}`, `visitDate`, `proof: {decision}` |
| `GET /api/reviews/admin/{id}/proof` | admin | WebP |
| `POST /api/reviews/admin/{id}/proof` | admin | `{accepted:boolean}` → decision (once; 409 after) |
| `POST /api/reviews/admin/{id}/moderate` | admin | Existing hide/restore. A hide now also queues `review-removed` to the author (member's account or guest e-mail) with the reason. `OwnReviewState.review` gains `hiddenReason` (reason of the latest `hide` event) so a member sees it. |
| `DELETE /api/reviews/admin/{id}/guest` | admin | Deletion on request of a guest review: deletes its events, reply, link, proof, mails and the row in one transaction. Only `author_user_id IS NULL`. |

Unconfirmed guest reviews older than 7 days are deleted by the moderation mail worker (one
statement per tick, `LIMIT 100`).

### 5.8 Review reports (slice 4)

| Method + path | Who | Effect |
|---|---|---|
| `POST /api/reviews/{reviewId}/report` | owner of the review's business (approved) | `{reason, explanation, idempotencyKey}`. Review must be visible. One active report per review (409 `REPORT_EXISTS`, answer the existing id). |
| `PUT /api/reviews/reports/{id}/image` | the reporter | Raw image, while `open`, within 1 h of creation, once. |
| `GET /api/reviews/businesses/{id}/reports/own` | owner | `[{reviewId, status}]` for the owner's business, so the list can show "Prijava poslana". |
| `GET /api/admin/review-reports?state=open\|resolved&page=` | admin | Screen 4 (Recenzije): business title, quoted review text, author name, author kind (`gost, email potvrđen`, `član`), "uz dokaz", reason, explanation, attachment count, status, inspection state if any. |
| `GET /api/admin/review-reports/{id}/image` | admin | WebP |
| `POST /api/admin/review-reports/{id}/remove` | admin | `{reason}` 2–500: hides the review through the existing moderate path with that reason (event + `review-removed` mail), report `removed`. |
| `POST /api/admin/review-reports/{id}/keep` | admin | `{note?}`; report `kept`. |
| `POST /api/admin/review-reports/{id}/inspect` | admin | `{rule, brief, inspectorId, idempotencyKey}`: creates an inspection with `review_report_id` (5.1 rules), report `inspecting`. The finding then appears in the moderation queue; the admin decides the review here (remove/keep) and the business there (warning/close). |

In slice 4 the moderation queue (5.1) also lists `open` review reports as read-only items
(type `review-report`, rule "Lažna recenzija", "Prijava vlasnika djelatnosti", action "Pogledaj"
→ `/administracija/prijavljene-recenzije`), as drawn on Opomene screen 4.

## 6. Mails (Bosnian only; `src/server/mail/moderation.ts`)

Add each kind to the `Outgoing` union, `mailKinds`, `messageIdentity`
(`<moderation-{id}@domain>`) and `emailContent` in `src/server/auth/mail.ts`, and an example to
`src/server/mail/examples.ts` (group "Opomene i recenzije"). Queue worker
`deliverNextModerationMail(pool, baseURL, send)` copies `approval-email.ts`: claim with
`FOR UPDATE SKIP LOCKED`, 5-minute lease, backoff `2^failures` minutes up to 360, at most 12
failures; started by `startModerationMailWorker()` in `src/instrumentation.ts` (15 s tick, 10 per
tick). Content is read from the referenced rows at send time. A recipient account that is erased
or has no confirmed e-mail is marked accepted without sending. Tests inject a fake sender only.

| Kind | To | Subject / title | Body |
|---|---|---|---|
| `warning` | `owner_user_id` | "Opomena za {djelatnost} — AhiBizz" / "Opomena {n} od 3" | rule label, finding, ("Utvrđeno nenajavljenom provjerom {datum}." for inspector source), "Treća opomena suspenduje ovu djelatnost. Nalog i ostale djelatnosti nisu pogođeni." Button "Moje djelatnosti" → the account's businesses path (`accountSectionPath` from `src/lib/account-return.ts`). Note: "Ako misliš da opomena nije tačna, odgovori na ovaj email ili piši podršci." |
| `business-suspension` | owner | "Djelatnost {djelatnost} je suspendovana — AhiBizz" / "Djelatnost je suspendovana" | "Treća opomena: {rule}. {finding}", "Djelatnost se ne vidi u pretrazi, na mapi ni na svojoj stranici. Nalog i ostale djelatnosti ostaju.", same button and note. |
| `account-suspension` | the account | "Nalog je suspendovan — AhiBizz" / "Nalog je suspendovan" | reason; "Prijava i tvoje djelatnosti nisu dostupni dok je nalog suspendovan." No button (cannot sign in); `url` = site origin; note: reply goes to support. |
| `inspection-task` | inspector | "Novi zadatak inspekcije — AhiBizz" / "Nenajavljena provjera" | business title, city, rule label; "Ne najavljuj posjetu." Button "Otvori zadatak" → `/inspekcija/{id}`. Never the reporter or report text beyond the admin's brief (do not put the brief in mail either; it is in the app). |
| `review-confirmation` | guest e-mail | "Potvrdi recenziju — AhiBizz" / "Potvrdi recenziju" | "Tvoja recenzija za {djelatnost} se objavljuje kad je potvrdiš." Button "Objavi recenziju" → `/recenzija/potvrda#k={token}` (token in the fragment so it never reaches server logs; the worker makes a new 32-byte token, stores its hash with `expires = now()+72h` and only then sends). Note: "Link vrijedi 72 sata. Ako recenziju nisi pisao ti, zanemari ovu poruku." |
| `review-removed` | author | "Recenzija je uklonjena — AhiBizz" / "Recenzija je uklonjena" | "Tvoja recenzija za {djelatnost} je uklonjena. Razlog: {razlog}" |

Update `docs/DEFINICIJA.md` §5 ("Email ide samo za …") and §4 (role "Inspektor") in the slice
that adds the mail or role.

## 7. Screens (board → route → component)

All new pages start with `await requireOpen();`. Components only render and call the client API
in `src/lib/moderation.ts` / `src/lib/reviews.ts`. Colours, radii and motion only via tokens
(`globals.css`, `motion.css`); no gold. Reuse `ScreenBar`, `RowGroup/Row/RowPill`,
`ConfirmButton`, the admin styles in `src/components/admin/*.module.css` and the support styles
`src/components/support/resources.module.css`. Danger tones via the existing danger tokens.

| # | Board screen | Route | Component |
|---|---|---|---|
| O1 | Administracija · Opomene po djelatnostima | `/administracija/opomene/nalog/[id]` | `src/components/moderation/AccountWarnings.tsx`: header (initials, name, "Nalog aktivan/suspendovan"), "Opomene po djelatnostima" rows "{title} · {city} · {n} od 3" with pill (n od 3, "Suspendovana", "bez opomena"), per non-suspended row "Daj opomenu"; note "Opomene se broje za svaku djelatnost posebno. …"; card "Cijeli nalog" with "Suspenduj cijeli nalog" (confirm sheet with required reason). Entry: account rows in the admin "Nalozi" pane (add "Opomene" link), queue items, support item redirect. Since 2026-12-11 ("DA") the header also shows the owner's e-mail and membership, and a warning opened in the side panel shows "Dokaz" with its evidence photos (or "Bez slika."); both are read by `account()` for the administration only. |
| O2 | Nova opomena | `/administracija/opomene/nova?djelatnost={id}[&inspekcija={id}\|&prijava={id}]` | `NewWarning.tsx`: business + "{n} od 3", rule chips (six), "Šta je utvrđeno" (prefilled from the inspector's `observed` when from an inspection), "Dokaz" (up to 4 photos, uploaded after the warning is created; with an inspection its photos are shown read-only), "Ko je utvrdio" (Inspektor only when an inspection is given; else Administracija), button "Daj opomenu", note "Opomenu daje administracija kad inspektor potvrdi nalaz. Vlasnik dobija email s pravilom i opisom." |
| O2a | Nova opomena · izbor djelatnosti (owner, 2026-12-11) | `/administracija/opomene/nova` (no `djelatnost`) | `WarningBusinessPicker.tsx`: "Izaberi objavljenu djelatnost. Opomena se daje djelatnosti, ne cijelom nalogu."; search "Naziv djelatnosti ili vlasnik" (live; title, city or owner's name, at most 80 characters); table "Objavljene djelatnosti" with Djelatnost (logo, name, city) · Vlasnik · Opomene (dots, "{n} od 3"), 30 a page; a row opens O2 for that business, whose header then reads "Vlasnik: {ime}". Read only (owner, 2026-12-11, "DA"): `warningBusinesses(headers, page, query)` in `src/server/moderation/service.ts`, `GET /api/admin/moderation/businesses?page=&q=`, administration only; published, not suspended, not the administration's own businesses; no name once the owner is erased. Nothing is written here. An address with `inspekcija` or `prijava` but no `djelatnost` stays no page. |
| O3 | Treća opomena | same page, sheet | When the server answers `SUSPENSION_CONFIRMATION_REQUIRED` or the count is 2: sheet "Treća opomena za {title}", "{title} se suspenduje: ne vidi se u pretrazi, na mapi ni na profilu.", "Nalog i ostale djelatnosti ostaju. Vlasnik odmah dobija email s razlogom.", buttons "Daj opomenu i suspenduj djelatnost" (danger) / "Odustani". |
| O4 | Nalazi i prijave | `/administracija/opomene` | `ModerationQueue.tsx`: tabs "Otvoreni · {n}" / "Riješeni"; report card (title, rule · details, "Prijava gosta/člana · {date}", "Pošalji inspektora", "Odbaci"), finding card ("Nalaz inspektora · nenajavljena posjeta {date}", "Dokaz", "Opomena" → O2, "Odbaci" = close), assigned card ("Inspektor poslan · čeka nalaz", "Otkaži"), review-report card (slice 4, "Pogledaj"). Footer note "Prijavu šalje bilo ko, i gost. …". "Pošalji inspektora" opens a sheet: inspector picker (matching city first), rule, brief prefilled from the report text, "Pošalji". AdminHome row "Opomene i inspekcija" with "Otvoreni: {n}". |
| O8 | Izdate opomene (owner, 2026-12-11) | `/administracija/opomene/izdate[?trazi=&stranica=n]` | `IssuedWarnings.tsx`: every warning given, newest first, 30 a page; table Djelatnost (with "Vlasnik: {ime}") · Opomena (dots, "{n} od 3") · Pravilo · Ko je utvrdio · Datum; search "Djelatnost ili vlasnik"; a row opens the warning in the side panel (a sheet on a phone) with "Šta je utvrđeno" and "Sve opomene naloga" → O1. Read only: `issued(headers, page, query)` in `src/server/moderation/service.ts` reads `business_warning` with its business and owner (no name once erased), administration only (`role='owner'`), no endpoint, no migration. Tab under Opomene and a row in Meni. |
| O5 | Inspektor · Nenajavljena provjera | `/inspekcija` (list) and `/inspekcija/[id]` | `InspectionTasks.tsx`, `InspectionTask.tsx`: badge "Inspektor · oznaku dodijelila administracija", card "Zadatak od administracije" (title, city, brief, "Ne najavljuj posjetu."), "Nalaz" chips (Prekršaj potvrđen / Sve u redu), "Šta si vidio", "Datum posjete", "Dokaz" (≤ 4 photos; "Vidi ga samo administracija."), "Pošalji nalaz". Entry: a row "Inspekcija" in the account quick menu and overview, shown only to inspectors (read via `GET /api/inspection/tasks` returning 403 for others; cache nothing). |
| O6 | Vlasnik · Moje djelatnosti | inside `BusinessManager` (owner list) | `OwnerWarnings.tsx` per business card: pill "Opomena {n} od 3" or "Suspendovana" or "Bez opomena"; latest warning "{rule}. {finding}" (+ "utvrđeno nenajavljenom provjerom {date}"); "Treća opomena suspenduje ovu djelatnost. Nalog i ostale djelatnosti nisu pogođeni."; links "Pravila" (`/pravila-zajednice`) and "Piši podršci" (`reportUrl("warning", id)`); footer "Ako misliš da opomena nije tačna, piši podršci. Odgovor stiže na email." A suspended business hides "Objavi" and shows "Suspendovana" instead of its status. |
| O7 | Oznaka Inspektor | `/administracija/inspektori` and `/administracija/inspektori/[id]` | `Inspectors.tsx`: search approved accounts (reuse `listAccounts`), card with name and "Volonter · {areas}", "Uloga: Inspektor · Prima zadatke i šalje nalaze" toggle, "Područje" chips + "Dodaj grad", note "Oznaku Inspektor dodjeljuje samo administracija. Inspektor ne vidi ko je poslao prijavu i ne daje opomene." AdminHome row "Inspektori". |
| P | (entry, implied by "anyone reports") | `/djelatnosti/[id]/prijavi` | `ReportBusiness.tsx`: rule chips, "Šta si vidio" (20–1000), "Pošalji prijavu", sent state "Prijava je poslana. Administracija šalje nenajavljenu provjeru." Link "Prijavi kršenje pravila" on the business page (not for its owner). |
| R1 | Svako, i gost · Napiši recenziju | business page reviews (`BusinessReviews.tsx`) | Form: stars "Ocjena", "Šta je bilo dobro, a šta loše" with hint "Napiši konkretno: šta, kada i kako. Najmanje 40 znakova." and a live count, "Ime i prezime" + "Datum posjete" (guests; members see their name), "Email (ne objavljuje se)" (guests), "Dodaj dokaz (nije obavezno)" "Račun ili slika. Vidi ga samo administracija.", "Pošalji recenziju", guest note "Bez naloga: šaljemo link na email, a recenzija se objavljuje kad ga otvoriš." Sent state for guests: "Provjeri email i otvori link da se recenzija objavi." |
| R1b | (confirmation landing) | `/recenzija/potvrda` | `GuestReviewConfirm.tsx`: reads `#k=` on the client, button "Objavi recenziju" (one tap; a mail scanner opening the link publishes nothing), states "Recenzija je objavljena." + link to the business, "Link je istekao ili je već iskorišten." |
| R2 | Kako se recenzija vidi | `BusinessReviews.tsx` | Each item: initials, name, "Posjeta {date}" (when set), text, pill "Uz dokaz", "Prijavi" (member: existing content report; owner of the business: R3), owner's reply as today. Note under list: "Svaka recenzija ima ime, datum posjete i opis. „Uz dokaz” znači da je administracija vidjela račun ili sliku." |
| R3 | Vlasnik · Prijavi lažnu recenziju | sheet in `BusinessReviews.tsx` for the business owner | `ReviewReportSheet.tsx`: the review quoted, "Zašto misliš da nije tačna" chips (four reasons), "Objasni", "Dokaz" ("Npr. obavijest o zatvaranju. Vidi samo administracija."), "Pošalji prijavu", note "Recenzija ostaje vidljiva dok administracija ne odluči. Lažna recenzija se uklanja." After sending the item shows "Prijava poslana". |
| R4 | Administracija · Prijavljene recenzije | `/administracija/prijavljene-recenzije` | `ReviewReports.tsx`: tabs "Otvorene · {n}" / "Riješene"; card: business, quoted text, author · kind, "Vlasnik: {reason}", explanation, "· {n} prilog", buttons "Dokazi", "Ukloni" (sheet with required reason "Razlog koji autor vidi"), "Ostavi", "Pošalji inspektora". Footer "Uklonjena recenzija dobija razlog koji autor vidi. Ako recenzija otkrije kršenje pravila, ide nenajavljena inspekcija." Entry: AdminHome/ReviewsAdmin link. Existing `ReviewsAdmin.tsx` gains guest/visit/proof display, "Prihvati dokaz"/"Odbij dokaz", and "Obriši na zahtjev" for guest reviews. |

Add every new admin path to `adminReturnPath` in `src/lib/admin-navigation.ts` (with a test).
Pages under `app/(public)`; none in `app/(otvoreno)` (the app is closed, these are app pages).

## 8. Interface text and translations

One new catalog `src/lib/i18n/messages/moderation.ts` (area: warnings, inspection, review trust,
in the app and in the administration), imported in `src/lib/i18n/catalog.ts` and named in
`docs/I18N.md`. Before adding a key, search all of `src/lib/i18n/catalog.ts` and
`src/lib/i18n/messages/*.ts`: texts already there are reused, never added twice (known: "Piši
podršci", likely "Pravila", "Odustani", "Recenzije", "Prijavi", "Ocjena", "Dokaz",
"Pošalji"). `tests/i18n.test.ts` must pass. Every Bosnian string in section 7 and the labels in
section 2 go through `t()` / `msg()`; rows are `"bs": [en, de, ar, tr]` with the same
placeholders, e.g.:

```ts
"Opomena {count} od 3": ["Warning {count} of 3", "Verwarnung {count} von 3", "الإنذار {count} من 3", "Uyarı {count}/3"],
"Suspendovana": ["Suspended", "Gesperrt", "موقوف", "Askıya alındı"],
"Uz dokaz": ["With proof", "Mit Nachweis", "مع إثبات", "Kanıtlı"],
"Posjeta {date}": ["Visit {date}", "Besuch {date}", "الزيارة {date}", "Ziyaret {date}"],
```

Mail texts stay Bosnian and outside the catalog (docs/I18N.md). Ti-form, ijekavica, concise.

## 9. What stays out (needs the owner's word first)

- Lifting a business suspension and revoking a warning (not drawn; the schema keeps
  `business_suspension.previous_status` for it). Until then a mistaken warning is corrected only
  by a reviewed migration or database operation, recorded in the handover.
- Expiry of warnings (owner: none decided).
- Automatic account suspension; enforcing that an account suspension follows a business
  suspension.
- Appeals workflow beyond "Piši podršci" (support request subject `warning`).
- Push or in-app activity notifications for warnings, tasks or reports (mail only).
- Inspector payments, scheduling, maps or routes; inspectors per category.
- Guest editing or withdrawing a review (support only); guest reports carry no contact.
- Mail to the business owner when his review report is decided (he sees the state in the list).
- PDF proofs (images only).
- Notifying reporters about the outcome.
- Changing the privacy of member review names.

## 10. Build slices

Each slice: run the migration on the probe database
(`DATABASE_URL='postgres://probe:probe-local-only@127.0.0.1:54329/ahibizz_probe?sslmode=disable' node scripts/migrate.mjs`),
`pnpm check`, `pnpm build`; record automated, browser and database checks separately; do not
commit; never touch `next-env.d.ts` or `AGENTS.md`.

1. **Warnings, suspension, inspectors, inspections (database + server).** 0071 complete (section 3).
   `src/lib/moderation.ts`, `src/server/moderation/*` for 5.1–5.6, routes
   `src/app/api/admin/moderation/[...path]/route.ts`, `src/app/api/inspection/[...path]/route.ts`,
   `src/app/api/moderation/[...path]/route.ts`, directory changes 5.4, support subject 5.5, mail
   kinds `warning, business-suspension, account-suspension, inspection-task` with content,
   examples and worker (section 6). DEFINICIJA §4/§5/§7 updated. Tests: unit (validation, HTTP
   handlers with fake services, mail content, `supportTarget('warning', …)`), integration
   `tests/integration/moderation-cases.mjs` registered in `directory.test.mjs`.
2. **Screens and mails in use for slice 1, public report entry.** O1–O7 and P (section 7), owner
   card in `BusinessManager`, AdminHome rows, admin accounts link, zahtjevi link + redirect page,
   catalog `moderation.ts`. No migration.
3. **Guest reviews.** 0072 complete (section 4, including the report tables slice 4 uses),
   5.7, mails `review-confirmation`, `review-removed`, R1, R1b, R2, ReviewsAdmin changes, privacy
   page text and `docs/handover/PRIVATNOST.md` (guest e-mail, proof, retention 7 days unconfirmed).
4. **Owner's review report and the administration's list.** 5.8, R3, R4, queue item in O4. No
   migration (0072 already holds the tables).

## 11. Tests that must exist

Unit (`tests/*.test.ts`, no database, no SMTP):
- `moderation.test.ts`: rule list and readers; input validation (lengths, rule ids, dates,
  areas); HTTP handler: origin, content type, unknown keys, 401/403 mapping, admin header,
  `SUSPENSION_CONFIRMATION_REQUIRED` passthrough, `APP_CLOSED`; image endpoints refuse wrong type
  and > 4 MB.
- `moderation-mail.test.ts`: each kind renders subject/title/button, no reporter text in
  `inspection-task`, token only in the fragment, no PII in logs (spy on `console.error`).
- `reviews.test.ts` additions: readers accept `visitDate`, `withProof`, guest author; validation
  40 chars, visit date bounds, guest name two words.
- `admin-navigation.test.ts`: new return paths. `opening.test.ts` picks up new pages
  automatically; make sure it passes. `i18n.test.ts` passes.

Integration (`tests/integration`, real Postgres in CI, isolated fixtures):
- 0071: warning 1, 2, 3 → business `draft`, `suspended_at` set, `business_suspension` row; a
  4th insert fails; concurrent inserts cannot both get sequence 2; warning on a removed business
  fails; `publish`/`moderate` on a suspended business answer `BUSINESS_SUSPENDED` and a direct
  `UPDATE … status='published'` violates the CHECK; public reads hide it (5.4 list); the owner's
  other business stays public; inspector guard (owner as inspector, unmarked account, removed
  business); inspection state moves and image freeze; warning from an `all_fine` inspection
  fails; `erase_account_content` succeeds for an owner with warnings, an inspector with tasks and
  a member reporter; support request subject `warning`.
- 0072: old short review can still be withdrawn and hidden; new review < 40 chars or without
  visit date fails; guest review invisible until confirmed, visible after, counted in the summary;
  one guest review per (business, e-mail); guest with the owner's e-mail refused; proof decision
  immutability; one active report per review; erasure of a member author removes proof, report
  and mails; erasure of a reporting owner removes his reports; `inspection.review_report_id`
  becomes NULL.
