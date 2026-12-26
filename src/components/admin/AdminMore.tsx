"use client";

import {
  adminMenu,
  investorApplicationsPath,
  preregistrationsPath,
} from "../../lib/admin-navigation";
import { adminItemCount } from "../../lib/admin-today";
import { AccountSwitch } from "../account/AccountSwitch";
import { phArrowSquareOut, phBriefcase, phSwap, phUserPlus } from "../ph-icons";
import { PanelGroup, PanelItem, PanelItemBody, PanelLight, PanelList, panel } from "../ui/Panel";
import { AdminHead } from "./AdminScreen";
import { adminIcons, useAdminShell } from "./AdminShell";

/** "Više" of the phone: the menu's items without a place in the dock, two lists, the account. */
export function AdminMore({ accountId }: { accountId: string }) {
  const { name, now, mail } = useAdminShell();
  return (
    <>
      <AdminHead title="Više" />
      <PanelList>
        {adminMenu.slice(4).map(({ id, label, href }) => (
          <PanelItem
            key={id}
            icon={adminIcons[id]}
            title={label}
            sub={id === "content" ? "Web, aplikacija, blog, reels" : undefined}
            end={
              now && id === "system" ? (
                <PanelLight tone={now.problems ? "danger" : "accent"}>
                  {now.problems ? `Ne radi: ${now.problems}` : "Sve radi"}
                </PanelLight>
              ) : (
                (id === "mail" ? mail : now && adminItemCount(now.counts, id)) || undefined
              )
            }
            href={href}
          />
        ))}
      </PanelList>
      <PanelGroup title="Ostali spiskovi">
        <PanelItem
          icon={phUserPlus}
          title="Pretprijave"
          end={now?.lists.preregistrations}
          href={preregistrationsPath}
        />
        <PanelItem
          icon={phBriefcase}
          title="Investitori"
          end={now?.lists.investors}
          href={investorApplicationsPath}
        />
      </PanelGroup>
      <PanelList>
        <PanelItem
          icon={phArrowSquareOut}
          title="Otvori AhiBizz"
          sub="Stranica kako je vide svi"
          href="/"
        />
        <AccountSwitch currentId={accountId} buttonClassName={panel.item} signOut>
          <PanelItemBody icon={phSwap} title="Prebaci nalog" sub={`Sada: ${name}`} chevron />
        </AccountSwitch>
      </PanelList>
    </>
  );
}
