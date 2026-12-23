# Web administration

Drawn on the design canvas on 2026-11-30 (AdminDashboard: six screens) and built from it. Access is unchanged: `/administracija` checks the owner role (the founder or the separate administration account), and every endpoint below checks the owner again.

Every figure comes from a database row. A figure without a source is never shown as 0: the tile is left out and listed under "Left out" below. Charging stays off.

## Menu (8 items)

Pregled · Odluke · Ljudi i djelatnosti · Sadržaj · Članarine · Statistika · Upozorenja · Sistem. Old links keep their meaning: `?odjeljak=pregled` is still the business review queue, `odobrenja`, `nalozi`, `djelatnosti` and `recenzije` still open their views. New values: `odluke`, `sadrzaj`, `clanarine`, `statistika`, `upozorenja`, `sistem`.

## Sources

| Screen element | Source |
|---|---|
| Nalozi | approved personal `auth_user`; "+N" = personal accounts created this ISO week (Sarajevo) |
| Aktivne djelatnosti | `directory_business` published and not removed; "+N" = `published_at` this month |
| Pregledi danas | `business_view_day` + `profile_view_day` for the Sarajevo day; no per cent when yesterday is 0 |
| Termini ove sedmice | `booking_entry` (not blocks) + customer `rental_booking` + customer `stay_booking` starting this week, cancelled and declined left out; "čeka potvrdu" = `requested` |
| Pozitivno ove sedmice | leader per category and city by `business_view_day` over 7 days (at least 20 views and a clear lead); most bookings over 7 days (at least 5); views +25 % over 30 days against at least 20 before |
| Ističe uskoro | active `promotion_order` ending within 30 days |
| Odluke: Novo | pending verified accounts; pending businesses, editorial revisions and image proposals; pending Reels; unresolved `support_request`; new `investor_application` |
| Odluke: Čeka dopunu | pending accounts without a confirmed e-mail (read-only); drafts returned with a reason (`directory_moderation_audit`, 30 days); Reels rejected in 14 days |
| Odluke: Riješeno danas | `auth_account_audit`, `directory_moderation_audit` by someone other than the owner, `business_reel.reviewed_at`, `support_request.resolved_at`, `investor_application.updated_at`, all on the Sarajevo day |
| Drawer | business fields, gallery/cover image count, map point, description length, owner, članarina, verification mark (separate from the članarina) |
| Članarine | `COALESCE(account_package.package,'basic')` for personal member accounts that keep a business; last `account_package_decision`; units over `packageUnitLimit`; Reels this week/today against `packageReels` (information only) |
| Statistika | `auth_user."createdAt"` per day; `business_view_day` (top 10, categories, funnel); `business_source_day` source `search` by city; `business_touch_day` kind `message`; bookings created (`booking_entry`, request events of rentals and stays); `business_view_hour` by weekday and hour |
| Upozorenja | decisions waiting over 48 h (reports over 24 h); accounts not confirming e-mail after 3 days; sponsored placements ending within 7 days (urgent within 2); published businesses without a map point, photos or 80 characters of description; accounts over their članarina; the good news above |
| Upozorenja: Sistem i uplate | what does not work at this moment (`watchedNow()`, src/server/system-log.ts) and payments held for a check (`billing_webhook_inbox` held and not resolved); always urgent, first in the list |
| Alati: Stanje sistema (`/administracija/stanje`) | problems of the moment, every job with its last success, `system_error` of the last 30 days (migration 0132); rules in `src/lib/system-watch.ts`, tests in `tests/system-log.test.ts` |

Rules are in `src/lib/admin-alerts.ts`; queries in `src/server/admin-*.ts`; tests in `tests/admin-overview.test.ts`, `tests/admin-messages.test.ts` and `tests/integration/admin-dashboard.test.mjs` (real PostgreSQL).

## Prepared messages

Texts are in `src/lib/admin-messages.ts` (ti, gender-neutral, no price, payment or badge). Nothing is sent by itself: the administrator opens the message, may change it and presses Pošalji. `POST /api/admin/messages` sends it through the ordinary messaging service as the administration account into the conversation with a **published** business; blocks and contact rules apply and the owner gets the usual entry in Obavijesti. No e-mail. "Odgodi" and the tile order are kept in the browser only (`ahibizz-admin:<accountId>:odgodi` / `:raspored`).

The "Dopuni profil" wording is a draft; the owner has not written it yet.

## Left out, and why

- Prihod od članarina, "0 KM": charging is off; there are no članarina receipts.
- Uplata kasni, rata kasni, članarina ističe, its start and end, Basic "besplatno do", the expiry heatmap, Produži, "Podsjeti emailom": `account_package` has no period or payment, the free-year start is an open question (docs/PROIZVOD.md), and no new e-mail is allowed.
- Opomene, rok za ispravku, Pošalji inspektora, Pravila i inspekcija: no table.
- Verification queue and documents, članarina requests, reviews waiting for publication: no request records (verification stays the direct switch in Djelatnosti).
- Pregledam column and assignees: one administration account, no field.
- Automatske poruke and scheduled sending: every message is reviewed and sent by hand.
- Pretrage po gradu: searches are not logged; shown instead as "Pregledi iz pretrage po gradu".
- Ctrl K, "isključi u Postavkama": an extra front or no source.
- Account expiry: no account expires; only the e-mail-confirmation age is shown.
- Map tiles and photo thumbnails in the drawer: counts and the map point are shown; the photos stay on the business's own screen.

Board decisions: accounts and Reels are approved or sent back on the board through their existing endpoints; businesses, reports and investors open their own screens, so no decision logic is duplicated. Dropping a card on Riješeno only opens the decision.

## Owner questions

1. When does a članarina start and end?
2. From when does the Basic free year count?
3. Should opomene and inspection exist?

Each needs a new migration numbered 0073 or higher (0071 and 0072 are taken by other branches). Nothing in this build adds a migration.
