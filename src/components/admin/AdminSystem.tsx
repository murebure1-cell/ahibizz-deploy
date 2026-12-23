"use client";

import { useState } from "react";
import {
  adminMailPath,
  adminSectionPath,
  openingMailPath,
  systemStatusPath,
} from "../../lib/admin-navigation";
import { counted, groupDigits } from "../../lib/admin-overview";
import {
  faultSeen,
  minutesAgo,
  openingWords,
  readAdminSystem,
  type SystemJob,
} from "../../lib/admin-system";
import { shortDate } from "../../lib/display-date";
import { watched } from "../../lib/system-watch";
import {
  phCreditCard,
  phDownloadSimple,
  phEnvelopeSimple,
  phListChecks,
  phLockSimple,
  phPaperPlaneTilt,
  phShield,
  phStorefront,
  phUsers,
} from "../ph-icons";
import { PanelGroup, PanelItem, PanelLight, PanelList, Ph, panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import { AdminHead, AdminState } from "./AdminScreen";
import { useAdminResource } from "./admin-data";
import styles from "./admin-system.module.css";
import { SystemNow } from "./SystemStatus";

const tables = [
  { title: "Članovi", icon: phUsers, href: "/api/admin/clanovi/izvoz" },
  { title: "Djelatnosti", icon: phStorefront, href: "/api/admin/djelatnosti/izvoz" },
  { title: "Uplate", icon: phCreditCard, href: "/api/admin/uplate/izvoz" },
];

/** "Sistem": what works, what went wrong, the mails, who leads, and the records. */
export function AdminSystem({ accountId }: { accountId: string }) {
  const system = useAdminResource(accountId, "/api/admin/sistem", "system", readAdminSystem);
  const [download, setDownload] = useState(false);
  const now = Date.now();
  const data = system.data;
  return (
    <>
      <AdminHead />
      <AdminState of={system} rows={5} />
      {data && (
        <div className={panel.halves}>
          <div>
            <SystemNow problems={data.problems}>
              Kad neki posao stane ili uplata ne prođe, dobiješ obavijest na telefon.
            </SystemNow>
            <PanelGroup title="Poslovi u pozadini">
              {data.jobs.map((job) => (
                <Job key={job.label} job={job} now={now} />
              ))}
              <PanelItem
                title={`Svih ${Object.keys(watched).length} poslova`}
                plain
                href={`${systemStatusPath}#poslovi`}
              />
            </PanelGroup>
            <PanelGroup title="Greške u zadnjih 30 dana">
              {data.fault ? (
                <>
                  <PanelItem
                    title={data.fault.title}
                    sub={faultSeen(data.fault)}
                    href={`${systemStatusPath}#greske`}
                  />
                  <PanelItem
                    title="Sve greške"
                    plain
                    end={groupDigits(data.faults)}
                    href={`${systemStatusPath}#greske`}
                  />
                </>
              ) : (
                <p className={panel.empty}>Nema zapisanih grešaka.</p>
              )}
            </PanelGroup>
          </div>
          <div>
            <PanelGroup title="Emailovi">
              <PanelItem
                icon={phEnvelopeSimple}
                title="Pregled emailova"
                sub="Tako izgleda svaki email koji šaljemo"
                href={adminMailPath}
              />
              <PanelItem
                icon={phPaperPlaneTilt}
                title="Email „AhiBizz je otvoren”"
                sub={
                  data.openingMailAt
                    ? `Poslan na ${counted(data.openingMails, ["adresu", "adrese", "adresa"])}, zadnji put ${shortDate(data.openingMailAt)}`
                    : "Nije poslan"
                }
                href={openingMailPath}
              />
            </PanelGroup>
            <PanelGroup title="Pristup">
              <PanelItem
                icon={phLockSimple}
                title="Otvaranje aplikacije"
                sub={openingWords(data.opening)}
              />
              <PanelItem
                icon={phShield}
                title="Ko vodi administraciju"
                sub={counted(data.administrators, ["nalog", "naloga", "naloga"])}
                href="/administracija/odvojena"
              />
            </PanelGroup>
            <PanelGroup title="Zapisi">
              <PanelItem
                icon={phListChecks}
                title="Dnevnik promjena"
                sub="Ko je šta promijenio i kada"
                href={`${adminSectionPath("log")}&prikaz=promjene`}
              />
              <PanelItem
                icon={phDownloadSimple}
                title="Preuzmi podatke"
                sub="Članovi, djelatnosti i uplate kao tabela"
                onClick={() => setDownload(true)}
              />
            </PanelGroup>
          </div>
        </div>
      )}
      <Sheet
        open={download}
        onClose={() => setDownload(false)}
        title="Preuzmi podatke"
        closeLabel="Zatvori"
      >
        <div className={styles.sheet}>
          <PanelList>
            {tables.map(({ title, icon, href }) => (
              <a key={href} href={href} download className={panel.item} data-icon="">
                <span className={panel.itemIcon}>
                  <Ph icon={icon} size={24} />
                </span>
                <span className={panel.itemText}>
                  <span className={panel.itemTitle}>{title}</span>
                </span>
                <span className={panel.itemEnd}>CSV</span>
              </a>
            ))}
          </PanelList>
        </div>
      </Sheet>
    </>
  );
}

function Job({ job, now }: { job: SystemJob; now: number }) {
  return (
    <PanelItem
      title={job.label}
      sub={job.problem && <span className={styles.whole}>{job.problem}</span>}
      end={
        job.problem ? (
          <PanelLight tone="danger">ne radi</PanelLight>
        ) : job.off ? (
          "isključeno"
        ) : job.at ? (
          <PanelLight>{minutesAgo(job.at, now)}</PanelLight>
        ) : (
          "čeka"
        )
      }
    />
  );
}
