"use client";

import {
  adminMailPath,
  investorApplicationsPath,
  openingMailPath,
  preregistrationsPath,
  systemStatusPath,
} from "../../lib/admin-navigation";
import { Row, RowGroup } from "../ui/Rows";
import { AdminHead } from "./AdminScreen";

/** Tools that are used now and then: the state of the server, mails, the opening, investors. */
export function AdminSystem({ accountId }: { accountId: string }) {
  return (
    <>
      <AdminHead lead={accountId} />
      <RowGroup>
        <Row
          icon="info"
          title="Stanje sistema"
          sub="Šta radi, šta ne radi i greške u zadnjih 30 dana"
          href={systemStatusPath}
        />
        <Row
          icon="mail"
          title="Email poruke"
          sub="Tekstovi mailova koje aplikacija šalje"
          href={adminMailPath}
        />
        <Row
          icon="bell"
          title="Email o otvaranju"
          sub="Šalje se ručno, nakon otvaranja"
          href={openingMailPath}
        />
        <Row
          icon="chart"
          title="Prijave investitora"
          sub="Prijava nije ugovor"
          href={investorApplicationsPath}
        />
        <Row icon="swap" title="Odvojena administracija" href="/administracija/odvojena" />
        <Row
          icon="people"
          title="Pretprijave"
          sub="Uvoz pretprijava i email osobama"
          href={preregistrationsPath}
        />
      </RowGroup>
    </>
  );
}
