"use client";

import {
  adminMailPath,
  businessCategoryPath,
  contentPaths,
  homeBannerPath,
  homeFeaturedPath,
  inspectorsPath,
  investorApplicationsPath,
  mapPointsPath,
  openingMailPath,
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

/**
 * Tools that are used now and then: mails, the opening, inspectors, investors, the catalogue and
 * the separate account. What has its own place under Djelatnosti or Sadržaj (warnings, imports,
 * pre-registrations, locations, categories, reported reviews) is not repeated here: one item
 * stands in one place (docs/DEFINICIJA.md, part 8).
 */
export function AdminSystem() {
  return (
    <div className={styles.rowsWide}>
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
      <RowGroup title="Inspekcija">
        <Row icon="people" title="Inspektori" href={inspectorsPath} />
      </RowGroup>
      <RowGroup title="Katalog">
        <Row
          icon="layers"
          title="Kategorije djelatnosti"
          sub="Promijeni kategoriju ili potkategoriju djelatnosti"
          href={businessCategoryPath}
        />
        <Row
          icon="pin"
          title="Tačke na mapi"
          sub="Iz tačne adrese, za djelatnosti bez tačke"
          href={mapPointsPath}
        />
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
