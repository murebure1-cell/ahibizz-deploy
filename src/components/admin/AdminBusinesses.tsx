"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import {
  type BusinessRow,
  businessesPerPage,
  businessFilterIds,
  businessFilters,
  businessListPath,
  businessViewQuery,
  readBusinessPage,
  readBusinessView,
} from "../../lib/admin-businesses";
import { attentionRules } from "../../lib/admin-home";
import {
  adminBusinessPath,
  businessesBack,
  memberCardPath,
  newBusinessPath,
  readAdminBusiness,
} from "../../lib/admin-navigation";
import { counted, plainDate } from "../../lib/admin-overview";
import { businessGapLabel, completenessOfBusiness } from "../../lib/business-completeness";
import { businessSuspended, type DirectoryReply } from "../../lib/directory-client";
import type { DirectoryBusiness } from "../../server/directory/types";
import { BusinessManager } from "../directory/BusinessManager";
import { PanelChips, PanelFact, PanelList, PanelSearch, panel } from "../ui/Panel";
import { AdminHead, AdminPager, AdminState } from "./AdminScreen";
import { useAdminShell } from "./AdminShell";
import { useAdminResource } from "./admin-data";
import { useListView } from "./list-view";
import { type AdminMessage, MessageSheet } from "./MessageSheet";

/**
 * Djelatnosti: the list of all of them, and one opened in its own screen. The address says which
 * one, so Back returns to the list. The last one opened stays under the list: what was typed into
 * it is still there when it is opened again.
 */
export function AdminBusinesses({ accountId, active }: { accountId: string; active: boolean }) {
  const params = new URLSearchParams(useSearchParams()?.toString() ?? "");
  const { asLeft } = useAdminShell();
  const named = params.has("nova") ? "nova" : readAdminBusiness(params);
  const open = active ? named : null;
  const [kept, setKept] = useState(open);
  if (open && open !== kept) setKept(open);
  return (
    <>
      {active && !open && <BusinessList accountId={accountId} />}
      {kept && (
        <div className={panel.page} hidden={kept !== open}>
          {kept === "nova" ? (
            <>
              <AdminHead back={businessesBack} title="Nova djelatnost" />
              <BusinessManager
                expectedAccountId={accountId}
                active={kept === open}
                isOwner
                initialAll
                embedded
                startCreation
                onCreationClosed={() => {
                  setKept(null);
                  window.history.replaceState(null, "", asLeft(businessesBack.href));
                }}
              />
            </>
          ) : (
            <OpenBusiness key={kept} accountId={accountId} active={kept === open} id={kept} />
          )}
        </div>
      )}
    </>
  );
}

function BusinessList({ accountId }: { accountId: string }) {
  const { view, show, words, setWords } = useListView(readBusinessView, businessListPath);
  const query = businessViewQuery(view);
  const businesses = useAdminResource(
    accountId,
    `/api/admin/djelatnosti${query ? `?${query}` : ""}`,
    "businesses",
    readBusinessPage,
  );
  const data = businesses.data;
  return (
    <>
      <AdminHead>
        <PanelSearch
          label="Traži djelatnost"
          placeholder="Naziv, vlasnik ili mjesto"
          value={words}
          onChange={setWords}
        />
        <Link href={newBusinessPath} prefetch={false} className={panel.main}>
          Dodaj djelatnost
        </Link>
      </AdminHead>
      <PanelChips
        label="Stanje djelatnosti"
        chips={businessFilterIds.map((id) => ({
          id,
          label: businessFilters[id],
          count: data?.counts[id],
        }))}
        value={view.show}
        onChange={(next) => show({ show: next })}
      />
      <AdminState of={businesses} rows={5} />
      {data && (
        <>
          <div className={panel.scroll} aria-busy={businesses.loading}>
            {data.rows.length > 0 ? (
              <table className={panel.table}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "30%" }}>
                      Djelatnost
                    </th>
                    <th scope="col" data-wide="" style={{ width: "17%" }}>
                      Vlasnik
                    </th>
                    <th scope="col" data-wide="" style={{ width: "13%" }}>
                      Mjesto
                    </th>
                    <th scope="col" data-wide="" style={{ width: "19%" }}>
                      Stanje
                    </th>
                    <th scope="col">
                      <span className={panel.srOnly}>Radnja</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <Business key={row.id} row={row} />
                  ))}
                </tbody>
              </table>
            ) : (
              <p className={panel.empty}>
                {view.q ? `Nema djelatnosti za „${view.q}”.` : "Ovdje nema nijedne djelatnosti."}
              </p>
            )}
          </div>
          <AdminPager
            page={view.page}
            size={businessesPerPage}
            total={data.counts[view.show]}
            onPage={(page) => show({ page })}
          />
        </>
      )}
    </>
  );
}

function Business({ row }: { row: BusinessRow }) {
  return (
    <tr>
      <td>
        <span className={panel.two}>
          <span dir="auto">{row.title}</span>
          <span>
            <span className={panel.wide}>{row.category}</span>
            {/* A phone has no room for the column that says it. */}
            <span className={`${panel.tone} ${panel.narrow}`} data-tone={row.tone}>
              {row.label}
            </span>
          </span>
        </span>
      </td>
      <td data-wide="">
        <Link href={memberCardPath(row.owner.id)} prefetch={false}>
          {row.owner.name}
        </Link>
      </td>
      <td data-wide="" dir="auto">
        {row.city}
      </td>
      <td data-wide="">
        <span className={panel.tone} data-tone={row.tone}>
          {row.label}
        </span>
      </td>
      <td>
        <div className={panel.acts}>
          <Link
            href={adminBusinessPath(row.id)}
            prefetch={false}
            className={`${row.act === "Pregledaj" ? panel.main : panel.quiet} ${panel.small}`}
          >
            {row.act}
            <span className={panel.srOnly}>: {row.title}</span>
          </Link>
        </div>
      </td>
    </tr>
  );
}

function standing(item: DirectoryBusiness): string {
  if (businessSuspended(item)) return "Suspendovana nakon treće opomene. Ne vidi se.";
  if (item.status === "pending") return "Čeka tvoj pregled. Objavi je ili je vrati s razlogom.";
  if (item.status === "archived") return "Sakrivena. Ne vidi se, a može se vratiti.";
  if (item.status === "draft") return "Nacrt. Još nije poslana na pregled.";
  if (item.editorialRevision || item.pendingMedia)
    return "Izmjene čekaju pregled. Ljudi vide staro dok ih ne odobriš.";
  return "Objavljena i vidljiva svima.";
}
/** What to look at before it is published: the gaps of the profile and a description of a few words. */
function missing(item: DirectoryBusiness, categories: DirectoryReply["categories"]): string {
  const gaps: string[] = completenessOfBusiness(item, categories ?? []).map(
    (gap) => businessGapLabel[gap],
  );
  const written = item.description?.trim().length ?? 0;
  if (written > 0 && written < attentionRules.shortDescription)
    gaps.push(`duži opis (sad ${counted(written, ["znak", "znaka", "znakova"])})`);
  return gaps.join(", ") || "Ništa, profil je potpun";
}

/**
 * One business: whose it is and what it lacks above the business's own editor, where everything
 * about it is decided (publish, return, approve changes, hide, delete).
 */
function OpenBusiness({
  accountId,
  active,
  id,
}: {
  accountId: string;
  active: boolean;
  id: string;
}) {
  const { refresh } = useAdminShell();
  const [read, setRead] = useState<DirectoryReply | null>(null);
  const [message, setMessage] = useState<AdminMessage | null>(null);
  // The editor reads again after each decision; what waits is then counted again too.
  const loaded = useCallback(
    (reply: DirectoryReply) => {
      setRead(reply);
      refresh();
    },
    [refresh],
  );
  const item = read?.items?.[0];
  const owner = item && read?.owners?.[item.ownerId];
  const category = (of: string | null) => read?.categories?.find((one) => one.id === of)?.name;
  const marks =
    item &&
    [item.sisterLed && "vodi je sestra", item.womenOnlyService && "samo za žene"].filter(Boolean);
  return (
    <>
      <AdminHead
        back={businessesBack}
        title={item?.title ?? "Djelatnost"}
        lead={item && standing(item)}
      >
        {item?.status === "published" && (
          <a href={`/djelatnosti/${id}`} target="_blank" rel="noreferrer" className={panel.quiet}>
            Javni profil
          </a>
        )}
        {item && owner && (
          <button
            type="button"
            className={panel.quiet}
            onClick={() =>
              setMessage({
                recipient: owner.name,
                to:
                  item.status === "published"
                    ? { businessId: id, title: item.title }
                    : { memberId: item.ownerId },
                body: "",
              })
            }
          >
            Napiši poruku
          </button>
        )}
      </AdminHead>
      {item && (
        <PanelList>
          <PanelFact label="Vlasnik">
            {owner ? (
              <Link href={memberCardPath(item.ownerId)} prefetch={false} className={panel.inline}>
                {owner.name}
              </Link>
            ) : (
              "Nepoznat"
            )}
          </PanelFact>
          <PanelFact label="Kategorija">
            {[category(item.categoryId), category(item.subcategoryId)].filter(Boolean).join(" · ")}
          </PanelFact>
          <PanelFact label="Nedostaje">{missing(item, read?.categories)}</PanelFact>
          {marks && marks.length > 0 && <PanelFact label="Oznake">{marks.join(", ")}</PanelFact>}
          <PanelFact label="Zadnja izmjena">{plainDate(item.updatedAt)}</PanelFact>
        </PanelList>
      )}
      <BusinessManager
        expectedAccountId={accountId}
        active={active}
        isOwner
        initialAll
        adminVerification
        embedded
        onlyBusinessId={id}
        onLoaded={loaded}
      />
      <MessageSheet
        accountId={accountId}
        message={message}
        ready={["mapa", "dopuna"]}
        onClose={() => setMessage(null)}
      />
    </>
  );
}
