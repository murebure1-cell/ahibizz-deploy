"use client";

import { type EditedPage, happenedOn, readContentHub } from "../../lib/admin-content";
import {
  adminMailPath,
  adminReelsPath,
  adminSectionPath,
  contentPaths,
  homeBannerPath,
} from "../../lib/admin-navigation";
import { counted } from "../../lib/admin-overview";
import { landingEditorPath } from "../../lib/landing-editor";
import { socialPostsAdminPath } from "../../lib/social-posts";
import {
  phArticle,
  phDeviceMobile,
  phEnvelopeSimple,
  phFilmStrip,
  phImage,
  phLaptop,
  phMegaphone,
  phQuestion,
  phStar,
  phTag,
  phTranslate,
} from "../ph-icons";
import { PanelGroup, PanelItem, panel } from "../ui/Panel";
import { AdminHead, AdminState } from "./AdminScreen";
import { useAdminResource } from "./admin-data";

/** "Sadržaj": everything visitors read and see, each part with where it stands now. */
export function AdminContent({ accountId }: { accountId: string }) {
  const content = useAdminResource(accountId, "/api/admin/sadrzaj", "content", readContentHub);
  const hub = content.data;
  const now = new Date();
  const stands = (page: EditedPage) =>
    page
      ? `${page.draft ? "nacrt od" : "objavljeno"} ${happenedOn(page.at, now)}`
      : "nije mijenjana";
  const waiting = (count: number, what = "") =>
    count ? `${counted(count, ["čeka", "čekaju", "čeka"])}${what}` : "ništa ne čeka";
  return (
    <>
      <AdminHead />
      {content.error && <AdminState of={content} />}
      <div className={panel.halves}>
        <div>
          <PanelGroup title="Web i aplikacija">
            <PanelItem
              icon={phLaptop}
              title="Web stranica"
              sub="Naslovna koju vide gosti: tekst, slike, raspored"
              end={hub && stands(hub.site)}
              href={landingEditorPath}
            />
            <PanelItem
              icon={phDeviceMobile}
              title="Početna u aplikaciji"
              sub="Redovi, baneri i boje"
              end={hub && stands(hub.home)}
              href={contentPaths.design}
            />
            <PanelItem
              icon={phMegaphone}
              title="Baneri"
              sub="Naši i plaćeni, po gradu i državi"
              end={hub && counted(hub.banners, ["aktivan", "aktivna", "aktivnih"])}
              href={homeBannerPath}
            />
          </PanelGroup>
          <PanelGroup title="Tekstovi">
            <PanelItem
              icon={phArticle}
              title="Blog"
              sub="Članci i kategorije bloga"
              end={hub && counted(hub.articles, ["objavljen", "objavljena", "objavljenih"])}
              href={contentPaths.articles}
            />
            <PanelItem
              icon={phQuestion}
              title="Pitanja i odgovori"
              sub="Stranica Pomoć"
              end={hub?.questions}
              href={contentPaths.questions}
            />
            <PanelItem
              icon={phTranslate}
              title="Prijevodi"
              sub="Engleski, njemački, arapski, turski"
              end={
                hub && (hub.untranslated ? `${hub.untranslated} bez prijevoda` : "sve prevedeno")
              }
              href={contentPaths.translations}
            />
          </PanelGroup>
        </div>
        <div>
          <PanelGroup title="Šta objavljuju članovi">
            <PanelItem
              icon={phFilmStrip}
              title="Reels"
              sub="Pregled, skrivanje, istek"
              end={hub && waiting(hub.reels)}
              href={adminReelsPath}
            />
            <PanelItem
              icon={phStar}
              title="Recenzije"
              sub="Sve recenzije i odgovori vlasnika"
              end={hub?.reviews}
              href={adminSectionPath("reviews")}
            />
            <PanelItem
              icon={phTag}
              title="Akcije"
              sub="Popusti s QR kodom"
              end={hub && counted(hub.offers, ["aktivna", "aktivne", "aktivnih"])}
              href={contentPaths.offers}
            />
          </PanelGroup>
          <PanelGroup title="Objave za mreže">
            <PanelItem
              icon={phImage}
              title="Instagram i Facebook"
              sub="Gotovi predlošci slika i reela"
              end={hub && waiting(hub.posts, " tvoje „da”")}
              href={socialPostsAdminPath}
            />
            <PanelItem
              icon={phEnvelopeSimple}
              title="Izgled emailova"
              sub="Pogledaj svaki email koji šaljemo"
              end={hub?.mails}
              href={adminMailPath}
            />
          </PanelGroup>
        </div>
      </div>
    </>
  );
}
