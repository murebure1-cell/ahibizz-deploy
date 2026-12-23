"use client";

import { contentPaths, homeBannerPath } from "../../lib/admin-navigation";
import { landingEditorPath } from "../../lib/landing-editor";
import { socialPostsAdminPath } from "../../lib/social-posts";
import { Row, RowGroup } from "../ui/Rows";
import { AdminHead } from "./AdminScreen";
import styles from "./admin-web.module.css";

/** Reels, articles, the look of the app, categories and reviews: what visitors read and see. */
export function AdminContent({ accountId }: { accountId: string }) {
  return (
    <>
      <AdminHead lead={accountId} />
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
            icon="share"
            title="Objave za mreže"
            sub="Odobrene objave za AhiBizz Facebook i Instagram"
            href={socialPostsAdminPath}
          />
        </RowGroup>
      </div>
    </>
  );
}
