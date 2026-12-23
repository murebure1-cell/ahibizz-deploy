"use client";

import Link from "next/link";
import { useState } from "react";
import { type AdminCase, type AdminHome, readAdminHome } from "../../lib/admin-home";
import {
  adminListPath,
  adminSectionPath,
  memberCardPath,
  sponsoredBannersPath,
} from "../../lib/admin-navigation";
import { counted, groupDigits, kmText } from "../../lib/admin-overview";
import { adminItemCount } from "../../lib/admin-today";
import { homeDayLine, inThisMonth, reminderDay, waitingSince } from "../../lib/display-date";
import { phMagnifyingGlass } from "../ph-icons";
import {
  PanelFigures,
  PanelItem,
  PanelLight,
  PanelList,
  PanelSection,
  Ph,
  panel,
} from "../ui/Panel";
import { AdminHead, AdminState } from "./AdminScreen";
import { useAdminShell } from "./AdminShell";
import { useAdminResource } from "./admin-data";
import { caseIcons, reminderIcon } from "./case-icons";

/** Danas: what waits, what the administration asked to be reminded of, and what is worth a look. */
export function AdminToday({ accountId }: { accountId: string }) {
  const { now: shell } = useAdminShell();
  const home = useAdminResource(accountId, "/api/admin/danas", "home", readAdminHome);
  const now = new Date();
  return (
    <>
      <AdminHead title="Danas" lead={<span className={panel.wide}>{homeDayLine(now, "bs")}</span>}>
        {shell && (
          <Link
            href={adminSectionPath("system")}
            prefetch={false}
            className={`${panel.link} ${panel.wide}`}
            data-quiet=""
          >
            <PanelLight first tone={shell.problems ? "danger" : "accent"}>
              {shell.problems ? `Ne radi: ${shell.problems}` : "Sve radi"}
            </PanelLight>
          </Link>
        )}
        <Link
          href={adminSectionPath("accounts")}
          prefetch={false}
          className={`${panel.round} ${panel.narrow}`}
          aria-label="Traži člana"
        >
          <Ph icon={phMagnifyingGlass} />
        </Link>
      </AdminHead>
      <AdminState of={home} rows={5} />
      {home.data && (
        <>
          <Figures figures={home.data.figures} now={now} />
          <div className={panel.columns}>
            <div>
              <Cases
                cases={home.data.cases}
                total={shell ? adminItemCount(shell.counts, "today") : home.data.cases.length}
                now={now}
              />
            </div>
            <div>
              <Reminders reminders={home.data.reminders} now={now} />
              <Attention attention={home.data.attention} />
            </div>
          </div>
        </>
      )}
    </>
  );
}

function Figures({ figures, now }: { figures: AdminHome["figures"]; now: Date }) {
  return (
    <div className={panel.wide}>
      <PanelFigures
        label="Brojke"
        figures={[
          {
            id: "members",
            label: "Članovi",
            value: groupDigits(figures.members),
            note: `${counted(figures.membersWeek, ["novi", "nova", "novih"])} ove sedmice`,
          },
          {
            id: "businesses",
            label: "Djelatnosti",
            value: groupDigits(figures.businesses),
            note: `${counted(figures.businessesWeek, ["nova", "nove", "novih"])} ove sedmice`,
          },
          {
            id: "views",
            label: "Pregledi danas",
            value: groupDigits(figures.viewsToday),
            note: `jučer ${groupDigits(figures.viewsYesterday)}`,
          },
          {
            id: "bookings",
            label: "Termini",
            value: groupDigits(figures.bookingsWeek),
            note: "ove sedmice",
          },
          ...(figures.paidMonth === null
            ? []
            : [
                {
                  id: "paid",
                  label: "Uplate",
                  value: kmText(figures.paidMonth),
                  note: `${inThisMonth(now)}${figures.trial ? ", probno" : ""}`,
                },
              ]),
        ]}
      />
    </div>
  );
}

/** "prije 2 h", and on a phone "2 h". */
function Waiting({ since }: { since: string }) {
  const words = since.replace(/^prije /, "");
  return (
    <>
      {words !== since && <span className={panel.wide}>prije </span>}
      {words}
    </>
  );
}

/** A phone shows the first four and opens the rest in place; a computer shows them all. */
function Cases({ cases, total, now }: { cases: AdminCase[]; total: number; now: Date }) {
  const [all, setAll] = useState(false);
  const short = !all && cases.length > 4;
  return (
    <PanelSection title="Čeka tebe" count={total}>
      <PanelList short={short}>
        {cases.map((item) => (
          <PanelItem
            key={`${item.kind}-${item.id}`}
            icon={caseIcons[item.kind]}
            tone={item.kind === "payments" ? "danger" : undefined}
            title={item.title}
            sub={item.detail}
            end={<Waiting since={waitingSince(item.at, now)} />}
            href={item.href}
          />
        ))}
        {short && (
          <PanelItem title={`Još ${cases.length - 4}`} plain onClick={() => setAll(true)} />
        )}
        {cases.length === 0 && <p className={panel.empty}>Ništa ne čeka. Sve je riješeno.</p>}
      </PanelList>
    </PanelSection>
  );
}

function Reminders({ reminders, now }: { reminders: AdminHome["reminders"]; now: Date }) {
  return (
    <PanelSection title="Podsjetnici" count={reminders.length}>
      <PanelList>
        {reminders.map((item) => {
          const day = reminderDay(item.on, now);
          return (
            <PanelItem
              key={item.id}
              icon={reminderIcon(item.body)}
              title={item.body.split("\n", 1)[0]}
              sub={item.member}
              end={
                <span className={panel.tone} data-tone={day.due ? "warn" : undefined}>
                  {day.text}
                </span>
              }
              href={memberCardPath(item.memberId)}
            />
          );
        })}
        {reminders.length === 0 && (
          <p className={panel.empty}>Ove sedmice nema podsjetnika. Dodaješ ih u kartici člana.</p>
        )}
      </PanelList>
    </PanelSection>
  );
}

function Attention({ attention }: { attention: AdminHome["attention"] }) {
  const rows = [
    {
      title: "Djelatnosti bez fotografije",
      count: attention.noPhoto,
      href: adminListPath("businesses", "bez-fotografije"),
    },
    {
      title: "Bez tačke na mapi",
      count: attention.noPin,
      href: adminListPath("businesses", "bez-tacke"),
    },
    {
      title: "Bez opisa ili s kratkim opisom",
      count: attention.noDescription,
      href: adminListPath("businesses", "kratak-opis"),
    },
    {
      title: "Email nije potvrđen duže od 3 dana",
      count: attention.unconfirmed,
      href: adminListPath("accounts", "email-dugo"),
    },
    {
      title: "Plaćeno mjesto ističe ove sedmice",
      count: attention.ending,
      href: sponsoredBannersPath,
    },
  ].filter((row) => row.count > 0);
  if (rows.length === 0) return null;
  return (
    <PanelSection title="Vrijedi pogledati" count={rows.reduce((sum, row) => sum + row.count, 0)}>
      <PanelList>
        {rows.map((row) => (
          <PanelItem key={row.title} title={row.title} end={row.count} href={row.href} />
        ))}
      </PanelList>
    </PanelSection>
  );
}
