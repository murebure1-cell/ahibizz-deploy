"use client";

import { type ReactNode, useState } from "react";
import { businessGapLabel, completenessOfBusiness } from "../../lib/business-completeness";
import { restoredStatus } from "../../lib/business-location";
import { businessSuspended } from "../../lib/directory-client";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { hasMenuCategory } from "../../lib/menu-categories";
import type { OwnBusinessWarnings } from "../../lib/moderation";
import { localNumber } from "../../lib/number-format";
import { type OwnBusinesses, ownBusinessState, reelsLeftLine } from "../../lib/own-businesses";
import type { DirectoryBusiness } from "../../server/directory/types";
import { useI18n } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { OwnerWarnings } from "../moderation/OwnerWarnings";
import {
  phArrowSquareOut,
  phBed,
  phCalendarBlank,
  phCar,
  phChatCircle,
  phClock,
  phDotsThree,
  phEyeSlash,
  phFilmStrip,
  phForkKnife,
  phImage,
  phQrCode,
  phSealCheck,
  phShieldCheck,
  phStar,
  phTag,
} from "../ph-icons";
import { PanelGroup, PanelItem, PanelList, PanelSegment, Ph, panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import { BusinessChanges } from "./BusinessChanges";
import { BusinessDeleteAction } from "./BusinessDeleteAction";
import { type CategoryOption, hasRentalCategory, hasStayCategory } from "./BusinessEditor";
import styles from "./my-businesses.module.css";

/** The screens of one business; BusinessManager opens them in place of the list. */
export type BusinessScreen = "edit" | "photos" | "hours" | "bookings" | "stays" | "cars";
export type OwnPart = "published" | "drafts" | "archived";
type Choice = "bookings" | "offers" | "reviews";
type Shown = { menu: DirectoryBusiness } | { choose: Choice };

/**
 * "Moje djelatnosti" on a computer (drawing of 2026-12-23): the parts, a table, and what concerns
 * all the businesses. Everything the phone's list offers for a business is in its row or behind
 * "…". The data, the writes and the screens stay BusinessManager's; below 1000 px only its own
 * list is drawn.
 */
export function MyBusinesses({
  items,
  own,
  categories,
  warnings,
  accountId,
  archived,
  chosen,
  disabled,
  failed,
  onPart,
  onRetry,
  onOpen,
  onMove,
  onDeleted,
  children,
}: {
  /** The list that is open; null while it is read. */
  items: DirectoryBusiness[] | null;
  /** The businesses outside the archive, known while the archive is open too, and the counts. */
  own: { active: DirectoryBusiness[]; summary: OwnBusinesses | null } | null;
  categories: CategoryOption[];
  warnings: Map<string, OwnBusinessWarnings>;
  accountId: string;
  archived: boolean;
  /** Null until a part is chosen: the published ones, or the drafts while nothing is published. */
  chosen: "published" | "drafts" | null;
  disabled: boolean;
  failed: boolean;
  onPart: (part: OwnPart) => void;
  onRetry: () => void;
  onOpen: (screen: BusinessScreen, item: DirectoryBusiness) => void;
  onMove: (item: DirectoryBusiness, action: "publish" | "archive" | "recover") => void;
  onDeleted: (item: DirectoryBusiness) => void;
  /** The pages of a list longer than one. */
  children: ReactNode;
}) {
  const { t, locale } = useI18n();
  // What the sheet shows stays while it closes.
  const [shown, setShown] = useState<Shown | null>(null);
  const [open, setOpen] = useState(false);
  const show = (what: Shown) => {
    setShown(what);
    setOpen(true);
  };
  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  const summary = own?.summary ?? null;
  const part: OwnPart = archived
    ? "archived"
    : (chosen ?? (summary && !summary.published && summary.drafts ? "drafts" : "published"));
  // shortcut: one page of 20 is split here; ask the server per part once an account may hold more.
  const rows = items?.filter(
    (item) => archived || (item.status === "published") === (part === "published"),
  );
  const none = summary
    ? summary.published + summary.drafts + summary.archived === 0
    : items?.length === 0 && !archived;

  const place = (item: DirectoryBusiness) =>
    [t(categories.find((c) => c.id === item.categoryId)?.name ?? ""), item.city?.trim()]
      .filter(Boolean)
      .join(" · ");
  const stays = (item: DirectoryBusiness) =>
    item.hasStayUnits || hasStayCategory(categories, item.categoryId, item.subcategoryId);
  const cars = (item: DirectoryBusiness) =>
    item.hasRentalVehicles || hasRentalCategory(categories, item.categoryId, item.subcategoryId);

  function row(item: DirectoryBusiness) {
    const state = ownBusinessState(item);
    const gaps =
      item.status === "published" || item.status === "pending"
        ? completenessOfBusiness(item, categories)
        : [];
    const warned = warnings.get(item.id);
    const returned =
      item.status === "draft" && item.moderationReturn?.version === item.version
        ? item.moderationReturn.reason
        : null;
    const reasons = [
      { title: t("Razlog vraćanja u nacrt"), text: returned },
      { title: t("Razlog odbijanja izmjena"), text: item.revisionRejection },
    ].filter(({ text }) => text);
    const answer = Boolean(warned && (warned.suspended || warned.warnings.length > 0));
    const more = answer || reasons.length > 0;
    return [
      <tr key={item.id} data-more={more || undefined}>
        <th scope="row">
          <span className={panel.two}>
            <span dir="auto">{item.title}</span>
            <span dir="auto">{place(item)}</span>
          </span>
        </th>
        <td>
          <span className={state.tone && panel.tone} data-tone={state.tone}>
            {t(state.text)}
          </span>
          {gaps.length > 0 && (
            <small className={styles.gaps}>
              {t("Treba dopuniti: {list}", {
                list: gaps.map((gap) => t(businessGapLabel[gap])).join(", "),
              })}
            </small>
          )}
        </td>
        <td>{item.weekViews !== undefined && localNumber(locale, item.weekViews)}</td>
        <td>
          <span className={`${panel.acts} ${styles.acts}`}>
            {item.status === "archived" ? (
              <button
                type="button"
                className={`${panel.quiet} ${panel.small}`}
                disabled={disabled}
                onClick={() => onMove(item, "recover")}
              >
                {restoredStatus(item) === "published" ? t("Vrati i objavi") : t("Vrati u nacrte")}
              </button>
            ) : (
              <>
                {item.status === "draft" && !businessSuspended(item) && (
                  <button
                    type="button"
                    className={`${panel.main} ${panel.small}`}
                    disabled={disabled}
                    onClick={() => onMove(item, "publish")}
                  >
                    {t("Pošalji na pregled")}
                  </button>
                )}
                <button
                  type="button"
                  className={`${panel.quiet} ${panel.small}`}
                  aria-label={t("Uredi {name}", { name: item.title })}
                  disabled={disabled}
                  onClick={() => onOpen("edit", item)}
                >
                  {t("Uredi")}
                </button>
              </>
            )}
            <button
              type="button"
              className={`${panel.round} ${styles.dots}`}
              aria-label={t("Još radnji: {name}", { name: item.title })}
              aria-haspopup="dialog"
              disabled={disabled}
              onClick={() => show({ menu: item })}
            >
              <Ph icon={phDotsThree} size={24} />
            </button>
          </span>
        </td>
      </tr>,
      more && (
        <tr key={`${item.id}:more`} className={styles.more}>
          <td colSpan={4}>
            <div>
              {answer && <OwnerWarnings warnings={warned} />}
              {reasons.map(({ title, text }) => (
                <p key={title}>
                  <strong>{title}</strong>
                  <span dir="auto">{text}</span>
                </p>
              ))}
            </div>
          </td>
        </tr>
      ),
    ];
  }

  function menu(item: DirectoryBusiness) {
    const kept = item.status !== "archived";
    const live = item.status === "published";
    const units = kept ? stays(item) : item.hasStayUnits;
    const vehicles = kept ? cars(item) : item.hasRentalVehicles;
    const warned = warnings.get(item.id);
    const clean = Boolean(warned && !warned.suspended && warned.warnings.length === 0);
    return (
      <>
        {live && (
          <PanelList>
            <PanelItem
              icon={phArrowSquareOut}
              title={t("Javni profil")}
              href={`/djelatnosti/${item.id}`}
            />
          </PanelList>
        )}
        {(item.editorialRevision || item.pendingMedia) && (
          <BusinessChanges business={item} categories={categories} />
        )}
        {kept && (
          <PanelGroup title={t("Podaci")}>
            <PanelItem
              icon={phImage}
              title={t("Slike")}
              onClick={run(() => onOpen("photos", item))}
            />
            <PanelItem
              icon={phClock}
              title={t("Radno vrijeme")}
              sub={t("Dani, sati i pogodnosti")}
              onClick={run(() => onOpen("hours", item))}
            />
            {!units &&
              !vehicles &&
              hasMenuCategory(categories, item.categoryId, item.subcategoryId) && (
                <PanelItem
                  icon={phForkKnife}
                  title={t("Jelovnik i meso")}
                  sub={t("Jela, cijene i porijeklo mesa")}
                  href={`/nalog/jelovnik?djelatnost=${item.id}`}
                />
              )}
            {live && (
              <PanelItem
                icon={phTag}
                title={t("Akcije")}
                sub={t("Popust uz AhiBizz i kod na pultu")}
                href={`/nalog/akcije?djelatnost=${item.id}`}
              />
            )}
            {live && (
              <PanelItem
                icon={phQrCode}
                title={t("Popust na kasi")}
                sub={t("Jednokratni kod za popust, 5 do 50%")}
                href={`/nalog/akcije/kasa?djelatnost=${item.id}`}
              />
            )}
          </PanelGroup>
        )}
        {(kept || units || vehicles) && (
          <PanelGroup title={t("Termini")}>
            {units && (
              <PanelItem
                icon={phBed}
                title={t("Sobe i apartmani")}
                sub={t("Jedinice, zahtjevi i zauzetost")}
                onClick={run(() => onOpen("stays", item))}
              />
            )}
            {vehicles && (
              <PanelItem
                icon={phCar}
                title={t("Automobili")}
                sub={t("Vozila, zahtjevi i zauzetost")}
                onClick={run(() => onOpen("cars", item))}
              />
            )}
            {kept && (units || vehicles) && (
              <PanelItem
                icon={phChatCircle}
                title={t("Zahtjevi za ponudu")}
                sub={t("Novi zahtjevi i ono što nudiš")}
                href={`/nalog/zahtjevi-ponude?djelatnost=${item.id}`}
              />
            )}
            {kept && !units && !vehicles && (
              <PanelItem
                icon={phCalendarBlank}
                title={t("Zahtjevi i termini")}
                sub={t("Usluge, termini i zahtjevi")}
                onClick={run(() => onOpen("bookings", item))}
              />
            )}
          </PanelGroup>
        )}
        {live && (
          <PanelGroup title={t("Vidljivost")}>
            <PanelItem
              icon={phFilmStrip}
              title={t("Reels")}
              href={`/nalog/reels?djelatnost=${item.id}`}
            />
          </PanelGroup>
        )}
        {(kept || clean) && (
          <PanelGroup title={t("Stanje")}>
            {clean && (
              <PanelItem icon={phShieldCheck} title={t("Opomene")} end={t("Bez opomena")} />
            )}
            {kept && (
              <PanelItem
                icon={phEyeSlash}
                title={t("Arhiviraj")}
                sub={t("Sakriva djelatnost; može se vratiti")}
                chevron={false}
                onClick={run(() => onMove(item, "archive"))}
              />
            )}
          </PanelGroup>
        )}
        <BusinessDeleteAction
          business={item}
          accountId={accountId}
          disabled={disabled}
          onDeleted={run(() => onDeleted(item))}
        />
      </>
    );
  }

  const target = (choice: Choice, item: DirectoryBusiness) =>
    choice === "bookings"
      ? {
          onClick: run(() =>
            onOpen(stays(item) ? "stays" : cars(item) ? "cars" : "bookings", item),
          ),
        }
      : {
          href:
            choice === "offers"
              ? `/nalog/akcije?djelatnost=${item.id}`
              : `/djelatnosti/${item.id}#recenzije`,
        };
  const active = own?.active ?? [];
  const published = active.filter((item) => item.status === "published");
  const choices = (choice: Choice) => (choice === "bookings" ? active : published);
  /** One business opens at once; of several the member first says which. */
  const lead = (choice: Choice) => {
    const [first, ...others] = choices(choice);
    return first && others.length === 0
      ? target(choice, first)
      : { onClick: () => show({ choose: choice }) };
  };
  // As the list holds it now; a business that has just left the list keeps what it showed.
  const opened =
    shown && "menu" in shown
      ? (items?.find((item) => item.id === shown.menu.id) ?? shown.menu)
      : null;

  return (
    <>
      <div className={styles.wide}>
        {none ? (
          <div className={panel.card}>
            <h2 className={panel.cardTitle}>{t("Još nemaš djelatnost")}</h2>
            <p className={styles.first}>
              {t("Objavi svoj posao. Administracija ga kratko pregleda prije objave.")}
            </p>
          </div>
        ) : (
          <>
            {own && (
              <PanelSegment
                label={t("Moje djelatnosti")}
                parts={[
                  {
                    label: t("Objavljene"),
                    count: summary?.published,
                    current: part === "published",
                    onSelect: () => onPart("published"),
                  },
                  {
                    label: t("Nacrti"),
                    count: summary?.drafts,
                    current: part === "drafts",
                    onSelect: () => onPart("drafts"),
                  },
                  {
                    label: t("Arhivirane"),
                    count: summary?.archived,
                    current: part === "archived",
                    onSelect: () => onPart("archived"),
                  },
                ]}
              />
            )}
            {!rows ? (
              failed ? (
                <button
                  type="button"
                  className={`${panel.quiet} ${styles.retry}`}
                  onClick={onRetry}
                >
                  {t("Pokušaj ponovo")}
                </button>
              ) : (
                <LoadingSkeleton label={t("Dohvaćanje djelatnosti…")} />
              )
            ) : (
              <div className={panel.scroll}>
                {rows.length === 0 ? (
                  <p className={panel.empty}>
                    {part === "published"
                      ? t("Nema objavljenih djelatnosti.")
                      : part === "drafts"
                        ? t("Nema nacrta.")
                        : t("Nema arhiviranih djelatnosti.")}
                  </p>
                ) : (
                  <table
                    className={`${panel.table} ${styles.table}`}
                    aria-label={t("Moje djelatnosti")}
                  >
                    <thead>
                      <tr>
                        <th scope="col">{t("Djelatnost")}</th>
                        <th scope="col">{t("Stanje")}</th>
                        <th scope="col">{t("Pregledi ove sedmice")}</th>
                        <th scope="col">
                          <span className={panel.srOnly}>{t("Radnje")}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>{rows.map(row)}</tbody>
                  </table>
                )}
              </div>
            )}
            {children}
            {active.length > 0 && (
              <div className={styles.groups}>
                <PanelGroup title={t("Za sve djelatnosti")}>
                  <PanelItem
                    icon={phCalendarBlank}
                    title={t("Termini i rezervacije")}
                    sub={t("Radno vrijeme, stolovi, vozila i sobe")}
                    {...lead("bookings")}
                  />
                  {published.length > 0 && (
                    <PanelItem
                      icon={phTag}
                      title={t("Akcije")}
                      sub={t("Popust s QR kodom")}
                      end={
                        summary && summary.offers > 0
                          ? t(
                              bosnianForm(
                                summary.offers,
                                msg("{count} aktivna"),
                                msg("{count} aktivne"),
                                msg("{count} aktivnih"),
                              ),
                              { count: summary.offers },
                            )
                          : undefined
                      }
                      {...lead("offers")}
                    />
                  )}
                  <PanelItem
                    icon={phFilmStrip}
                    title={t("Reels")}
                    sub={summary ? reelsLeftLine(t, summary.reels) : undefined}
                    href="/nalog/reels"
                  />
                </PanelGroup>
                <PanelGroup title={t("Povjerenje")}>
                  <PanelItem
                    icon={phSealCheck}
                    title={t("Verifikacija")}
                    sub={
                      active.every((item) => item.verified)
                        ? t("Verifikovana djelatnost")
                        : t("Pošalji dokaz da je djelatnost tvoja")
                    }
                    href="/nalog/verifikacija"
                  />
                  {published.length > 0 && (
                    <PanelItem
                      icon={phStar}
                      title={t("Recenzije")}
                      sub={
                        summary &&
                        (summary.reviews.count > 0
                          ? t("{value} od 5", {
                              value: localNumber(
                                locale,
                                summary.reviews.sum / summary.reviews.count,
                                { minimumFractionDigits: 1, maximumFractionDigits: 1 },
                              ),
                            })
                          : t("Još nema recenzija."))
                      }
                      end={
                        summary && summary.reviews.count > 0
                          ? localNumber(locale, summary.reviews.count)
                          : undefined
                      }
                      {...lead("reviews")}
                    />
                  )}
                </PanelGroup>
              </div>
            )}
          </>
        )}
      </div>
      {/* Outside the part that a narrow screen hides: a dialog in a hidden box would not show. */}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={opened?.title ?? t("Izaberi djelatnost")}
        closeLabel={t("Zatvori")}
      >
        <div className={styles.menu}>
          {opened && menu(opened)}
          {shown && "choose" in shown && (
            <PanelList>
              {choices(shown.choose).map((item) => (
                <PanelItem
                  key={item.id}
                  title={<bdi>{item.title}</bdi>}
                  sub={place(item)}
                  {...target(shown.choose, item)}
                />
              ))}
            </PanelList>
          )}
        </div>
      </Sheet>
    </>
  );
}
