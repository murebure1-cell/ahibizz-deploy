# Web administration

Drawn on the canvas "AhiBizz administracija" and approved by the owner on 2026-12-23; it replaced the six boards of 2026-11-30. One side menu holds everything: people (CRM), businesses, reports, payments, content (CMS) and the system. The screens are in plain Bosnian (`docs/I18N.md`).

Access is unchanged: `/administracija` and `/sadrzaj` check the owner role (the founder or the separate administration account), and every endpoint below checks the owner again. Every figure comes from a database row. A figure without a source is never shown as 0: it is left out and named under "Left out" below.

## Menu (7 items)

| Item | Its parts |
|---|---|
| Danas | |
| Članovi | Svi članovi · Pretprijave · Investitori |
| Djelatnosti | Spisak · Kategorije · Mapa i lokacije · Istaknuto na početnoj · Uvoz |
| Prijave i pravila | Čeka · Opomene · Recenzije · Inspektori · Dnevnik odluka |
| Pošta | Primljeno · Poslano · Nacrti · Šabloni |
| Članarine i brojke | Članarine · Krediti i uplate · Plaćena mjesta · Statistika |
| Sadržaj | the hub leads to the home editor, the look of the app, questions, translations, the blog, posts, banners, Reels, offers and reviews |
| Sistem | jobs, faults, who leads the administration, the opening and the e-mails |

A phone has a bar with Danas, Članovi, Djelatnosti, Prijave and "Više", which holds the rest.

The menu, the parts, the ways back and every address are in `src/lib/admin-navigation.ts`. Old addresses keep their meaning, because mails, notifications and the phone app hold them: `?odjeljak=pregled` is Djelatnosti filtered to "Čeka pregled", `odobrenja` is Članovi filtered to "Čeka odobrenje", `odluke` and `upozorenja` open Danas, `/sadrzaj` opens Sadržaj. A list keeps its filter, words and page in its address (`src/lib/admin-list.ts`), so Back returns to the same rows.

## Where the code is

A screen is a page (`src/app/(public)/administracija`, `…/sadrzaj`) or a pane of `AdminDashboard.tsx`; it reads one address under `/api/admin`, whose service is in `src/server/admin`; the shape and the words both sides share are in `src/lib/admin-*.ts`.

| Screen | Address read | Service |
|---|---|---|
| Frame: numbers beside the menu | `today` | `src/server/admin-today.ts` |
| Danas | `danas` | `admin/home.ts` |
| Svi članovi, CSV | `clanovi`, `clanovi/izvoz` | `admin/members.ts` |
| Kartica člana | read on the server; `clanovi/[id]/biljeske` writes | `admin/member-card.ts`, `admin/notes.ts` |
| Spisak djelatnosti, CSV | `djelatnosti`, `djelatnosti/izvoz` | `admin/businesses.ts` |
| Čeka (reports, questions, findings) | read on the server; decisions are server actions | `admin/reports.ts`, `support-requests.ts` |
| Dnevnik odluka | `dnevnik` | `admin/log.ts` |
| Članarine | `clanarine` | `admin-memberships.ts` |
| Krediti i uplate, CSV | `uplate`, `uplate/izvoz` | `admin/payments.ts` |
| Pomoć udruženja | `pomoc`, `pomoc/[id]` | `admin/aid.ts` |
| Plaćena mjesta | read on the server | `admin/places.ts`, `promotions/sponsored.ts` |
| Statistika | `statistics` | `admin-statistics.ts` |
| Sadržaj, Akcije | `sadrzaj`, `akcije` | `admin/content.ts` |
| Pitanja, Prijevodi | `tekstovi`, `tekstovi/pitanja`, `tekstovi/prijevod` | `admin/texts.ts`, `content-texts.ts` |
| Sistem | `sistem` | `admin/system.ts` |

`src/server/admin/http.ts` is the one door of these addresses: the session must be the administrator's and the screen drawn for that account; a change comes only from our own page, as small JSON. A new address goes into the list of `tests/closed-api.test.ts`.

Every table is written by `csv()` in `src/lib/admin-overview.ts`: UTF-8 with its mark, `;` between cells and a decimal comma, which is what Excel opens on a computer set to Bosnian.

The look is one set of pieces: `src/components/ui/Panel.tsx` with `panel.module.css` (title, segment, chips, search, figures, table, list, card) and `src/components/admin/AdminScreen.tsx` (the head, the way back, a failed read, the pager). A screen adds only what these do not hold. Never put a class of another sheet that sets `display` on an element that wears `panel.wide` or `panel.narrow`.

## Sources

| Screen element | Source |
|---|---|
| Danas: Čeka te | the rows the numbers beside the menu count, newest first, up to 50 of each kind: confirmed accounts waiting for approval; new businesses, changes and pictures; unresolved `support_request`; new `investor_application`; pending Reels; reported reviews; reports of broken rules and inspectors' findings; held payments; paid banners |
| Danas: Podsjetnici | open `admin_member_note.remind_on` until a week from now, the overdue ones first. The screen shows them; nothing is pushed or mailed on the day |
| Danas: figures | members and published businesses with this week's new ones; `business_view_day` + `profile_view_day` today and yesterday; bookings that start this week (`booking_entry` without blocks, `rental_booking`, `stay_booking`; cancelled and declined left out); paid this month, only while billing runs, marked „probno” while it is a test |
| Danas: Vrijedi pogledati | published businesses without a photo, a map point or a description of at least 80 characters; addresses not confirmed for 3 days; paid places that end within 7 days (`attentionRules`, `src/lib/admin-home.ts`). Each opens its list with that filter |
| Članovi: Dokle je | the first stage that holds: suspended, address not confirmed, waits for approval, waits for a look, published, draft not sent, no business. Search reads the name and the e-mail, and a number finds the phone of a business |
| Kartica člana | the account, its businesses, membership, credits, last sign-in and devices, warnings and reviews; "Historija" joins notes, payments, businesses, questions, reports and account decisions |
| Kartica člana: Ispravi ime ili email | `auth_user.name`; `email` only while it is not confirmed, then a new confirmation link is sent. Each is a row in `auth_account_audit` (0137) without the old or the new value |
| Bilješka | `admin_member_note` (0134), at most 2,000 characters: written once and never changed, only its reminder is moved or done. Erasing the account erases them |
| Pošta: Primljeno, Poslano | the mailbox `podrska@ahibizz.com`, read live over IMAP (`src/server/mailbox/imap.ts`, `MAILBOX_PASSWORD` on the server): the newest 200 letters of Inbox and of Sent, older ones by the search. Letters that name one another are one conversation. "Čeka odgovor": the last letter is theirs and not marked "Riješeno", a keyword kept on the letter in the mailbox. The number beside the menu is at most two minutes old |
| Pošta: sending | through the same SMTP as every mail of the app, from podrska@, or from privatnost@ when the letter came there; the copy is put into Sent. Six seconds to undo; a draft goes out once (`sending_at`). Files: five, 10 MB together, kept only while the screen is open |
| Pošta: Nacrti, Šabloni | `admin_mail_draft`, `admin_mail_template` (0141). A `{{field}}` must be filled before a letter may go, on the screen and on the server |
| Djelatnosti | one line for each: suspended, hidden, waits for a look, draft, without a map point, without a photo, with a short description, published (`businessStanding`, `src/lib/admin-businesses.ts`) |
| Dnevnik odluka | the audit rows and the decided rows of the tables named in `admin/log.ts`; what an owner does on their own business is not in it. Two lists: "Odluke" and "Promjene" |
| Statistika: Za čestitku | leader per category and city by `business_view_day` over 7 days (at least 20 views and a clear lead); most bookings over 7 days (at least 5); views +25 % over 30 days against at least 20 before |
| Plaćena mjesta | banners that wait (`promotion_order` pending), then every `promotion_order` that stands now, the one that ends first on top; one bought with test credits only while billing is a test; marked when it ends within 7 days |
| Članarine | every personal account that is not erased, with `COALESCE(account_package.package,'basic')`; the administration and the founder hold no limit; "Plaćena do" from `billing_subscription`, else `account_free_period`; "Zadnja uplata" is the last `billing_payment` that was not refunded whole, at our price in KM; "Uplate u …" are memberships and credits paid since the first of the month, less refunds; units over `packageUnitLimit`, Reels against `packageReels` (information only) |
| Pomoć udruženja | `association_aid` and `association_aid_payment` (0143): books only, no interest, no fee, no money through AhiBizz. The instalments are counted, never stored: equal, a month apart, the last one takes the odd feninga; payments fill them in their order and one is late from the day after it was due (`src/lib/association-aid.ts`). An entry is never changed: a wrong one is voided, with who voided it, and entered again |
| Krediti i uplate | `billing_webhook_inbox` held (a resolved one stays, with its note), `billing_payment` over 0, `credit_ledger` and refused `credit_order`, all of the current billing mode; "Riješi" writes down who looked and what was concluded, and nothing else |
| Statistika | `auth_user."createdAt"` per day; `business_view_day` (top 10, categories, funnel); `business_source_day` source `search` by city; `business_touch_day` kind `message`; bookings created (`booking_entry`, request events of rentals and stays); `business_view_hour` by weekday and hour; the same members as Članarine |
| Pitanja, Prijevodi | the words in the code, and over them `content_text` (0135): only the languages somebody changed. Refused when another person saved meanwhile. They hold for the website; e-mails, push, the text at Dodo and the phone app keep the words of the code |
| Sistem | what does not work at this moment (`watchedNow()`, `src/server/system-log.ts`), the last success of the jobs, faults of the last 30 days, who holds the administration, the opening |
| Stanje sistema (`/administracija/stanje`) | problems of the moment, every job with its last success, `system_error` of the last 30 days (0132); rules in `src/lib/system-watch.ts` |

## Answers and prepared messages

- A question to support is answered on the screen: the answer is kept in `support_request.answer` (0134), the member gets it in Obavijesti, under `/nalog/pitanja` and by e-mail (`support-answered`).
- Prepared messages are in `src/lib/admin-messages.ts` (ti, gender-neutral, no price, payment or badge). Nothing is sent by itself: the administrator opens the message, may change it and presses Pošalji. `POST /api/admin/messages` sends it through the ordinary messaging service as the administration account: into the conversation with a **published** business, or to the member who has none. Blocks and contact rules apply and the person gets the usual entry in Obavijesti. No e-mail.
- The "Dopuni profil" wording is a draft; the owner has not written it yet.

## Checks

`tests/admin-*.test.ts`, `tests/member-card.test.ts`, `tests/content-texts.test.ts`, `tests/system-log.test.ts` and `tests/billing-admin.test.ts` hold the rules without a database; `tests/integration/admin-dashboard.test.mjs` with its `admin-*-cases.mjs` runs the services on a real PostgreSQL.

## Left out, and why

- In Dnevnik: refused paid banners, categories, the home editor and the look of the app. Nothing records who changed them.
- "Produži" and "Podsjeti emailom" for a membership: a card is renewed by Dodo, and billing itself sends the reminders of the free year.
- Who handles a case: one administration account, no field.
- Automatic and scheduled messages: every message is reviewed and sent by hand.
- Pretrage po gradu: searches are not logged; shown instead as "Pregledi iz pretrage po gradu".
- The questions and translations of the phone app: they travel with the app's own release.
