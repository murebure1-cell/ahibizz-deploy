"use client";

import {
  adminMailPath,
  businessCategoryPath,
  businessImportPath,
  businessLocationBatchPath,
  contentPaths,
  homeBannerPath,
  homeFeaturedPath,
  inspectorsPath,
  investorApplicationsPath,
  mapPointsPath,
  moderationQueuePath,
  openingMailPath,
  preregistrationsPath,
  reviewReportsPath,
  sponsoredBannersPath,
} from "../../lib/admin-navigation";
import { landingEditorPath } from "../../lib/landing-editor";
import { socialPostsAdminPath } from "../../lib/social-posts";
import { ReviewsAdmin } from "../reviews/ReviewsAdmin";
import { Row, RowGroup } from "../ui/Rows";
import styles from "./admin-web.module.css";

/** Reels, articles, the look of the app, categories and reviews: what visitors read and see. */
export function AdminContent({ accountId, active }: { accountId: string; active: boolean }) {
  return (
    <div className={styles.stack}>
      <div className={styles.rowsWide}>
        <RowGroup title="Objave">
          <Row
            icon="play"
            title="Pregled Reelsa"
            sub="Čekaju pregled i objavljeni"
            href="/administracija/reels"
          />
          <Row icon="doc" title="Blog članci" href={contentPaths.articles} />
          <Row
            icon="book"
            title="Sav sadržaj"
            sub="Članci, izgled, kategorije"
            href={contentPaths.home}
          />
          <Row
            icon="layers"
            title="Uređivač naslovne"
            sub="Sekcije, tekstovi i prijevodi naslovne"
            href={landingEditorPath}
          />
          <Row icon="sliders" title="Izgled aplikacije" href={contentPaths.design} />
          <Row icon="layers" title="Kategorije" href={contentPaths.categories} />
          <Row
            icon="layers"
            title="Reklamni baner"
            sub="Postavlja samo administracija, bez naplate"
            href={homeBannerPath}
          />
          <Row
            icon="star"
            title="Istaknute na početnoj"
            sub="Bira samo administracija, najviše tri"
            href={homeFeaturedPath}
          />
          <Row
            icon="layers"
            title="Sponzorisani baneri"
            sub="Plaćeni Ahi kreditima, čekaju odobrenje"
            href={sponsoredBannersPath}
          />
          <Row
            icon="share"
            title="Objave za mreže"
            sub="Odobrene objave za AhiBizz Facebook i Instagram"
            href={socialPostsAdminPath}
          />
        </RowGroup>
      </div>
      <section className={styles.card} aria-labelledby="admin-reviews">
        <h2 id="admin-reviews" className={styles.cardTitle}>
          Recenzije
        </h2>
        <ReviewsAdmin key={accountId} expectedAccountId={accountId} active={active} />
      </section>
    </div>
  );
}

/** Tools that are used now and then: mails, imports, the opening, investors, the separate account. */
export function AdminSystem() {
  return (
    <div className={styles.rowsWide}>
      <RowGroup title="Pravila i inspekcija">
        <Row
          icon="shield"
          title="Opomene i inspekcija"
          sub="Prijave, nalazi, opomene"
          href={moderationQueuePath}
        />
        <Row icon="people" title="Inspektori" href={inspectorsPath} />
        <Row icon="star" title="Prijavljene recenzije" href={reviewReportsPath} />
      </RowGroup>
      <RowGroup title="Poruke i otvaranje">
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
        <Row icon="message" title="Zahtjevi i prijave" href="/administracija/zahtjevi" />
      </RowGroup>
      <RowGroup title="Uvoz i podaci">
        <Row icon="people" title="Pretprijave" href={preregistrationsPath} />
        <Row
          icon="pin"
          title="Tačke na mapi"
          sub="Iz tačne adrese, za djelatnosti bez tačke"
          href={mapPointsPath}
        />
        <Row
          icon="layers"
          title="Kategorije djelatnosti"
          sub="Promijeni kategoriju ili potkategoriju djelatnosti"
          href={businessCategoryPath}
        />
        <Row icon="download" title="Uvoz prijava djelatnosti" href={businessImportPath} />
        <Row icon="pin" title="Lokacije djelatnosti" href={businessLocationBatchPath} />
        <Row icon="layers" title="Kategorije" href={contentPaths.categories} />
      </RowGroup>
      <RowGroup title="AHI Investment i nalog">
        <Row
          icon="chart"
          title="Prijave investitora"
          sub="Prijava nije ugovor"
          href={investorApplicationsPath}
        />
        <Row icon="swap" title="Odvojena administracija" href="/administracija/odvojena" />
      </RowGroup>
    </div>
  );
}
