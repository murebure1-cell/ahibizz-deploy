import { accountSectionPath } from "../../lib/account-return";
import { ownQuestionsPath } from "../../lib/activity";
import { adminSectionPath } from "../../lib/admin-navigation";
import type { OpeningVariant } from "../../lib/opening-mail";
import { emailContent } from "../auth/mail";
import { billingEmailKinds } from "./billing";
import {
  type BookingMailEvent,
  type BookingMailFacts,
  bookingCopy,
  bookingMailCopy,
  bookingMailDetails,
  bookingMailPath,
  bookingMailRecipient,
} from "./booking";
import { renderAhiEmail } from "./layout";
import { sponsoredEmailKinds } from "./sponsored";

type MailExample = Readonly<{
  id: string;
  label: string;
  group: string;
  active: boolean;
  render: (origin: string) => ReturnType<typeof renderAhiEmail>;
}>;

const demoId = "00000000-0000-4000-8000-000000000001";
const demoRecipient = "primjer@example.invalid";

function accountExample(
  id: "verification" | "account-approved" | "password-reset",
  label: string,
  path: string,
): MailExample {
  return {
    id,
    label,
    group: "Nalog",
    active: true,
    render(origin) {
      const url = new URL(path, origin).href;
      return id === "account-approved"
        ? emailContent({ kind: id, to: demoRecipient, url, decisionId: demoId })
        : emailContent({ kind: id, to: demoRecipient, url });
    },
  };
}

type Detail = { label: string; value: string };
type PreviewAction = { actionLabel: string; path: string; recipient?: string };

function preview(
  id: string,
  group: string,
  label: string,
  intro: string,
  action: PreviewAction,
  details?: Detail[],
): MailExample {
  return {
    id,
    group,
    label: action.recipient ? `${action.recipient} · ${label}` : label,
    active: false,
    render(origin) {
      return renderAhiEmail({
        subject: `${label} — AhiBizz`,
        title: label,
        intro,
        actionLabel: action.actionLabel,
        url: new URL(action.path, origin).href,
        details,
      });
    },
  };
}

/** The events really sent; the others stay samples (src/server/booking-mail.ts). */
const sentBookingEvents = new Set<BookingMailEvent>([
  "owner-requested",
  "owner-cancelled",
  "customer-confirmed",
  "customer-declined",
  "customer-cancelled",
]);
const bookingFacts: readonly BookingMailFacts[] = [
  {
    category: "service",
    businessTitle: "Studio Primjer",
    item: "Klasična masaža",
    startsAt: new Date("2027-06-18T08:00:00Z"),
    endsAt: new Date("2027-06-18T08:45:00Z"),
    timezone: "Europe/Sarajevo",
  },
  {
    category: "rental",
    businessTitle: "Rent Primjer",
    item: "Gradski automobil",
    startsAt: new Date("2027-06-18T07:00:00Z"),
    endsAt: new Date("2027-06-20T13:00:00Z"),
    timezone: "Europe/Sarajevo",
  },
  {
    category: "stay",
    businessTitle: "Apartmani Primjer",
    item: "Apartman Jutro",
    checkIn: "2027-06-18",
    checkOut: "2027-06-20",
  },
];

function bookingExamples(facts: BookingMailFacts): MailExample[] {
  const { category } = facts;
  const events: BookingMailEvent[] = [
    "owner-requested",
    "customer-requested",
    "customer-confirmed",
    "customer-declined",
    "customer-cancelled",
    "owner-cancelled",
    ...(category === "service" ? (["customer-completed"] as const) : []),
  ];
  return events.map((event) => ({
    id: `${category}-${event}`,
    group: bookingCopy[category].group,
    label: `${bookingMailRecipient(category, event)} · ${bookingMailCopy(category, event).title}`,
    active: sentBookingEvents.has(event),
    render: (origin) =>
      emailContent({
        kind: "booking",
        to: demoRecipient,
        url: new URL(bookingMailPath(category, event, demoId), origin).href,
        category,
        event,
        details: bookingMailDetails(facts),
        mailId: demoId,
      }),
  }));
}

const businesses = {
  recipient: "Vlasnik",
  actionLabel: "Moje djelatnosti",
  path: accountSectionPath("businesses"),
};
const queue = {
  recipient: "Administrator",
  actionLabel: "Pregledaj djelatnosti",
  path: adminSectionPath("businessQueue"),
};
const contacts = { actionLabel: "Moji prijatelji", path: accountSectionPath("connections") };
const supportQueue = {
  recipient: "Administrator",
  actionLabel: "Otvori zahtjeve",
  path: "/administracija/zahtjevi",
};
const rules = {
  recipient: "Korisnik",
  actionLabel: "Pravila zajednice",
  path: "/pravila-zajednice",
};
const businessDetails = [{ label: "Djelatnost", value: "Studio Primjer" }];
const correctionDetails = [
  ...businessDetails,
  { label: "Razlog", value: "Dopuni adresu djelatnosti." },
];

/**
 * The members' notices of migration 0077 (src/server/notice-mail.ts), each in the form it is
 * sent. The people, businesses, devices and texts are made up.
 */
const noticeExamples: readonly MailExample[] = (
  [
    ["business-submitted", "Vlasnik · Djelatnost je poslana na pregled", "Djelatnosti"],
    ["business-published", "Vlasnik · Djelatnost je objavljena", "Djelatnosti"],
    ["business-returned", "Vlasnik · Djelatnost je vraćena na doradu", "Djelatnosti"],
    ["business-changes-rejected", "Vlasnik · Izmjene nisu prihvaćene", "Djelatnosti"],
    ["business-by-administration", "Vlasnik · Administracija je sakrila djelatnost", "Djelatnosti"],
    ["person-verified", "Profil je verifikovan", "Verifikacija"],
    ["business-verified", "Vlasnik · Djelatnost je verifikovana", "Verifikacija"],
    ["badge-removed", "Oznaka provjere je povučena", "Verifikacija"],
    ["account-rejected", "Nalog nije odobren", "Nalog"],
    ["support-received", "Primili smo tvoj zahtjev", "Podrška"],
    ["support-answered", "Odgovor na pitanje", "Podrška"],
    ["profile-deleted", "Nalog je obrisan", "Nalog"],
    ["password-changed", "Lozinka je promijenjena", "Sigurnost"],
    ["new-sign-in", "Prijava s novog uređaja", "Sigurnost"],
    ["new-message", "Nova poruka", "Poruke"],
    ["new-review", "Vlasnik · Nova recenzija", "Recenzije"],
    ["admin-waiting", "Administracija · Čeka pregled", "Administracija"],
    ["reel-decided", "Reel je objavljen ili vraćen", "Reelovi"],
  ] as const
).map(
  ([id, label, group]): MailExample => ({
    id: `notice-${id}`,
    label,
    group,
    active: true,
    render: (origin) => {
      const common = { to: demoRecipient, mailId: demoId };
      const at = "2026-12-03T09:42:00Z";
      const url = (path: string) => new URL(path, origin).href;
      const businesses = url(accountSectionPath("businesses"));
      switch (id) {
        case "business-submitted":
          return emailContent({
            kind: id,
            ...common,
            url: businesses,
            business: "Apartmani Primjer",
            at,
          });
        case "business-published":
          return emailContent({
            kind: id,
            ...common,
            url: url(`/djelatnosti/${demoId}`),
            business: "Apartmani Primjer",
            at,
          });
        case "business-returned":
          return emailContent({
            kind: id,
            ...common,
            url: businesses,
            business: "Apartmani Primjer",
            reason: "Dodaj bar tri fotografije prostora i tačnu adresu.",
          });
        case "business-changes-rejected":
          return emailContent({
            kind: id,
            ...common,
            url: businesses,
            business: "Apartmani Primjer",
            reason: "Nova fotografija ne prikazuje prostor djelatnosti.",
          });
        case "business-by-administration":
          return emailContent({
            kind: id,
            ...common,
            url: businesses,
            business: "Apartmani Primjer",
            what: "archive",
            at,
          });
        case "person-verified":
        case "business-verified":
          return emailContent({
            kind: "verification-result",
            ...common,
            url: url(accountSectionPath(id === "person-verified" ? "profile" : "businesses")),
            subject: id === "person-verified" ? "person" : "business",
            label: id === "person-verified" ? "Emir Primjerović" : "Apartmani Primjer",
            verified: true,
            reason: null,
            at,
          });
        case "badge-removed":
          return emailContent({
            kind: "verification-result",
            ...common,
            url: url("/nalog/verifikacija"),
            subject: "business",
            label: "Apartmani Primjer",
            verified: false,
            reason: "Vlasništvo djelatnosti nije potvrđeno.",
            at,
          });
        case "account-rejected":
          return emailContent({ kind: id, ...common, url: url("/") });
        case "support-received":
          return emailContent({
            kind: id,
            ...common,
            url: url("/pomoc"),
            topic: "Djelatnost i objava",
            question: "Kako da dodam drugu djelatnost na isti nalog?",
          });
        case "support-answered":
          return emailContent({
            kind: id,
            ...common,
            url: url(ownQuestionsPath),
            question: "Kako da dodam drugu djelatnost na isti nalog?",
            answer: "Otvori Moje djelatnosti i izaberi Dodaj djelatnost.\nSvaka ima svoj profil.",
          });
        case "profile-deleted":
          return emailContent({ kind: id, ...common, url: url("/"), at });
        case "password-changed":
          return emailContent({
            kind: id,
            ...common,
            url: url("/zaboravljena-lozinka"),
            at,
            device: "Android · Chrome",
          });
        case "new-sign-in":
          return emailContent({
            kind: id,
            ...common,
            url: url("/nalog/prijave"),
            at,
            device: "Windows · Edge",
          });
        case "new-message":
          return emailContent({
            kind: id,
            ...common,
            url: url(`/nalog?odjeljak=poruke&osoba=${demoId}`),
            from: "Lejla Hodžić",
            at,
          });
        case "new-review":
          return emailContent({
            kind: id,
            ...common,
            url: url(`/djelatnosti/${demoId}`),
            business: "Restoran Primjer",
            author: "Amra K.",
            rating: 4,
            text: "Ljubazno osoblje i brza usluga. Čekali smo malo duže na glavno jelo.",
          });
        case "admin-waiting":
          return emailContent({
            kind: id,
            ...common,
            url: url("/administracija"),
            what: "reel",
            business: "Restoran Primjer",
            subject: "Novi meni za zimu",
          });
        case "reel-decided":
          return emailContent({
            kind: id,
            ...common,
            url: url("/nalog?odjeljak=reels"),
            published: true,
            title: "Novi meni za zimu",
            business: "Restoran Primjer",
          });
      }
    },
  }),
);

export const mailExamples: readonly MailExample[] = [
  // The end of Basic's free first year (migration 0079); the date is made up.
  ...billingEmailKinds.map(
    (kind, index): MailExample => ({
      id: kind.replace("membership", "billing"),
      label: [
        "Basic · Besplatna godina ističe za 30 dana",
        "Basic · Besplatna godina ističe za 7 dana",
        "Basic · Besplatna godina je istekla",
      ][index] as string,
      group: "Članarina",
      active: true,
      render: (origin) =>
        emailContent({
          kind,
          to: demoRecipient,
          mailId: demoId,
          url: new URL("/naplata", origin).href,
          until: "27. 12. 2026.",
        }),
    }),
  ),
  // A place paid with Ahi credits (migration 0086); the business and the date are made up.
  ...sponsoredEmailKinds.map(
    (kind, index): MailExample => ({
      id: kind,
      label: ["Sponzorisano je počelo", "Sponzorisano ističe za 3 dana", "Sponzorisano je isteklo"][
        index
      ] as string,
      group: "Sponzorisano",
      active: true,
      render: (origin) =>
        emailContent({
          kind,
          to: demoRecipient,
          mailId: demoId,
          url: new URL(`/naplata/sponzorisano?djelatnost=${demoId}`, origin).href,
          business: "Studio Primjer",
          place: "Baner na početnoj",
          until: "27. 12. 2026.",
        }),
    }),
  ),
  accountExample(
    "verification",
    "Potvrda email adrese",
    "/api/auth/verify-email?token=primjer-nevazeci",
  ),
  accountExample("account-approved", "Odobrenje naloga", "/prijava"),
  accountExample(
    "password-reset",
    "Promjena lozinke",
    "/api/auth/reset-password/primjer-nevazeci?callbackURL=%2Fnova-lozinka",
  ),
  {
    // Sent by the administration's own step after an import of pre-registrations; the business
    // is made up. It has no button: the app is closed and nothing is asked of the person.
    id: "preregistration",
    label: "Djelatnost je dodana",
    group: "Pretprijave",
    active: true,
    render: (origin) =>
      emailContent({
        kind: "preregistration",
        to: demoRecipient,
        url: new URL("/", origin).href,
        businesses: [
          {
            title: "Studio Primjer",
            category: "Frizerski saloni",
            city: "Tuzla",
            gaps: ["mapPoint", "cover", "hours"],
          },
        ],
        noticeId: demoId,
      }),
  },
  // "AhiBizz je otvoren" in every form it can take, sent by the administration's own action
  // once the app is open (/administracija/otvaranje): each sentence the code can send stands in
  // one of these. The people, businesses and links are made up and lead nowhere.
  ...(
    [
      // id suffix, form, label, link, businesses, awaiting approval, setting confirms address
      ["sign-in", "sign-in", "Otvaranje · sa lozinkom", "/prijava", [], false, false],
      [
        "sign-in-pending",
        "sign-in",
        "Otvaranje · sa lozinkom, čeka odobrenje",
        "/prijava",
        ["Studio Primjer"],
        true,
        false,
      ],
      [
        "set-password",
        "set-password",
        "Otvaranje · bez lozinke, pretprijava",
        "/api/auth/reset-password/primjer-nevazeci?callbackURL=%2Fnova-lozinka",
        ["Stolarija Primjer", "Pekara Jutro"],
        true,
        true,
      ],
      [
        "set-password-approved",
        "set-password",
        "Otvaranje · bez lozinke, odobren",
        "/api/auth/reset-password/primjer-nevazeci?callbackURL=%2Fnova-lozinka",
        [],
        false,
        false,
      ],
      [
        "confirm",
        "confirm",
        "Otvaranje · email nije potvrđen",
        "/api/auth/verify-email?token=primjer-nevazeci&callbackURL=%2Fprijava%3Fpotvrdeno%3D1",
        [],
        true,
        false,
      ],
    ] as const satisfies readonly (readonly [
      string,
      OpeningVariant,
      string,
      string,
      readonly string[],
      boolean,
      boolean,
    ])[]
  ).map(
    ([suffix, variant, label, path, businesses, pending, confirmsAddress]): MailExample => ({
      id: `opening-${suffix}`,
      label,
      group: "Otvaranje",
      active: true,
      render: (origin) =>
        emailContent({
          kind: "opening",
          to: demoRecipient,
          variant,
          url: new URL(path, origin).href,
          businesses,
          pending,
          confirmsAddress,
          mailId: demoId,
        }),
    }),
  ),
  {
    // To the administration, at most once in ten minutes, by name only; the people are made up.
    id: "approval-review",
    label: "Administrator · Nalozi čekaju odobrenje",
    group: "Nalog",
    active: true,
    render: (origin) =>
      emailContent({
        kind: "approval-review",
        to: demoRecipient,
        url: new URL(adminSectionPath("approvalQueue"), origin).href,
        names: ["Emir Primjerović", "Lejla Hodžić"],
        total: 5,
        mailId: demoId,
      }),
  },
  // Warnings, suspensions and inspection (migration 0071). The business, finding and reason are
  // made up; an inspection task never carries the report or who sent it.
  ...(
    [
      ["warning", "Vlasnik · Opomena 1 od 3"],
      ["warning-inspected", "Vlasnik · Opomena nakon provjere"],
      ["business-suspension", "Vlasnik · Djelatnost je suspendovana"],
      ["account-suspension", "Nalog je suspendovan"],
      ["inspection-task", "Inspektor · Nenajavljena provjera"],
      ["review-confirmation", "Gost · Potvrdi recenziju"],
      ["review-removed", "Autor · Recenzija je uklonjena"],
    ] as const
  ).map(
    ([id, label]): MailExample => ({
      id: `moderation-${id}`,
      label,
      group: "Opomene i recenzije",
      active: true,
      render: (origin) => {
        const common = { to: demoRecipient, mailId: demoId };
        const businesses = new URL(accountSectionPath("businesses"), origin).href;
        const finding = "U vitrini je bilo meso bez oznake porijekla i bez halal certifikata.";
        switch (id) {
          case "warning":
          case "warning-inspected":
            return emailContent({
              kind: "warning",
              ...common,
              url: businesses,
              business: "Studio Primjer",
              sequence: id === "warning" ? 1 : 2,
              rule: "Standard za meso",
              finding,
              checkedOn: id === "warning" ? null : "2026-12-03",
            });
          case "business-suspension":
            return emailContent({
              kind: "business-suspension",
              ...common,
              url: businesses,
              business: "Studio Primjer",
              rule: "Standard za meso",
              finding,
            });
          case "account-suspension":
            return emailContent({
              kind: "account-suspension",
              ...common,
              url: new URL("/", origin).href,
              reason: "Prekršaji pravila su se nastavili i nakon suspenzije djelatnosti.",
            });
          case "inspection-task":
            return emailContent({
              kind: "inspection-task",
              ...common,
              url: new URL(`/inspekcija/${demoId}`, origin).href,
              business: "Studio Primjer",
              city: "Sarajevo",
              rule: "Standard za meso",
            });
          case "review-confirmation":
            // A made-up token: a real one is made by the worker at sending and stored only hashed.
            return emailContent({
              kind: "review-confirmation",
              ...common,
              url: new URL(`/recenzija/potvrda#k=${"x".repeat(43)}`, origin).href,
              business: "Salon Primjer",
            });
          case "review-removed":
            return emailContent({
              kind: "review-removed",
              ...common,
              url: new URL("/", origin).href,
              business: "Salon Primjer",
              reason: "Recenzija opisuje posjetu na dan kad je djelatnost bila zatvorena.",
            });
        }
      },
    }),
  ),
  ...bookingFacts.flatMap(bookingExamples),
  ...noticeExamples,
  preview(
    "business-submitted",
    "Djelatnosti",
    "Djelatnost čeka pregled",
    "Vlasnik je poslao djelatnost na pregled.",
    queue,
    businessDetails,
  ),
  preview(
    "business-changes-approved",
    "Djelatnosti",
    "Izmjene su objavljene",
    "Odobrene izmjene sada su vidljive na poslovnom profilu.",
    businesses,
    businessDetails,
  ),
  preview(
    "business-changes-declined",
    "Djelatnosti",
    "Izmjene su odbijene",
    "Pregledaj razlog i uredi djelatnost.",
    businesses,
    correctionDetails,
  ),
  preview(
    "business-inquiry",
    "Poruke",
    "Novi poslovni upit",
    "Primili ste novi upit za vaš oglas na AhiBizz platformi.",
    { recipient: "Vlasnik", actionLabel: "Vidi sve upite", path: accountSectionPath("messages") },
    businessDetails,
  ),
  preview(
    "business-assigned",
    "Djelatnosti",
    "Dodijeljena ti je djelatnost",
    "Sada možeš urediti poslovni profil u odjeljku Moje djelatnosti.",
    businesses,
    businessDetails,
  ),
  preview(
    "connection-requested",
    "Prijatelji",
    "Novi zahtjev za prijateljstvo",
    "Imaš zahtjev za prijateljstvo. Možeš ga pregledati u svom nalogu.",
    contacts,
  ),
  preview(
    "connection-accepted",
    "Prijatelji",
    "Zahtjev za prijateljstvo je prihvaćen",
    "Sada ste prijatelji.",
    contacts,
  ),
  preview(
    "support-reported",
    "Podrška",
    "Prijava sadržaja je zaprimljena",
    "Prijava je dostavljena administratoru.",
    rules,
    [{ label: "Predmet prijave", value: "Recenzija" }],
  ),
  preview(
    "support-admin-report",
    "Podrška",
    "Nova prijava sadržaja",
    "Prijava čeka pregled u administraciji.",
    supportQueue,
    [{ label: "Predmet prijave", value: "Recenzija" }],
  ),
  preview(
    "support-reviewed",
    "Podrška",
    "Prijava sadržaja je obrađena",
    "Administrator je označio tvoju prijavu kao obrađenu.",
    rules,
  ),
];
