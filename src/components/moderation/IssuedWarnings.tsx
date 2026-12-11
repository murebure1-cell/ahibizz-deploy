"use client";

import Form from "next/form";
import Link from "next/link";
import { useState } from "react";
import { issuedWarningsPath } from "../../lib/admin-tabs";
import { localDate } from "../../lib/display-date";
import {
  accountWarningsPath,
  moderationPaths,
  moderationRules,
  warningSources,
} from "../../lib/moderation";
import type { IssuedWarnings as Issued } from "../../server/moderation/service";
import { AdminScreen, AdminTable, Empty, Facts, Note, SidePanel, Who } from "../admin/AdminKit";
import kit from "../admin/kit.module.css";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { WarningDots } from "./AccountWarnings";
import look from "./warnings.module.css";

function pageHref(page: number, query: string | null) {
  const params = new URLSearchParams();
  if (query) params.set("trazi", query);
  if (page > 0) params.set("stranica", String(page + 1));
  const search = params.toString();
  return search ? `${issuedWarningsPath}?${search}` : issuedWarningsPath;
}

/**
 * Izdate opomene (prototype v5 "opomene/izdate", owner 2026-12-11): every warning given, newest
 * first. On a computer a row opens the warning beside the table; on a phone each row is a block
 * and the warning opens as a sheet. The whole account's warnings stay one link away.
 */
export function IssuedWarnings({ initial }: { initial: Issued }) {
  const { t, locale } = useI18n();
  const [shown, setShown] = useState<string | null>(null);
  const items = initial.items;
  const index = items.findIndex((item) => item.id === shown);
  const open = index >= 0 ? items[index] : null;
  return (
    <AdminScreen title={t("Izdate opomene")}>
      <div className={kit.toolbar}>
        <Form action={issuedWarningsPath} className={look.searchForm}>
          <label className={kit.search}>
            <span className={kit.sr}>{t("Djelatnost ili vlasnik")}</span>
            <Icon name="search" aria-hidden="true" />
            <input
              className={kit.input}
              type="search"
              name="trazi"
              maxLength={80}
              defaultValue={initial.query ?? ""}
              placeholder={t("Djelatnost ili vlasnik")}
            />
          </label>
          <button type="submit" className="button">
            {t("Traži")}
          </button>
        </Form>
      </div>
      {items.length === 0 ? (
        initial.query ? (
          <Empty
            icon="search"
            title={t("Ništa ne odgovara pretrazi.")}
            text={t("Provjeri slova ili pretraži po drugom dijelu imena.")}
            action={
              <Link className="button" href={issuedWarningsPath} prefetch={false}>
                {t("Očisti pretragu")}
              </Link>
            }
          />
        ) : initial.page > 0 ? (
          <Empty
            title={t("Na ovoj stranici nema opomena.")}
            action={
              <Link className="button" href={issuedWarningsPath} prefetch={false}>
                {t("Na prvu stranicu")}
              </Link>
            }
          />
        ) : (
          <Empty
            icon="warning"
            title={t("Nijedna opomena nije data.")}
            text={t("Opomena se daje iz nalaza inspektora ili iz provjere administracije.")}
            action={
              <Link className="button" href={moderationPaths.newWarning} prefetch={false}>
                <Icon name="plus" />
                {t("Nova opomena")}
              </Link>
            }
          />
        )
      ) : (
        <AdminTable
          label={t("Izdate opomene")}
          columns={[
            { label: t("Djelatnost") },
            { label: t("Opomena") },
            { label: t("Pravilo") },
            { label: t("Ko je utvrdio") },
            { label: t("Datum") },
          ]}
          selected={shown}
          onOpen={setShown}
          rows={items.map((item) => ({
            key: item.id,
            name: item.businessTitle,
            first: (
              <Who
                name={item.businessTitle}
                sub={
                  item.ownerName
                    ? t("Vlasnik: {ime}", { ime: item.ownerName })
                    : t("Nalog vlasnika je obrisan")
                }
                onOpen={() => setShown(item.id)}
              />
            ),
            cells: [
              [
                <span key="n" className={look.count}>
                  <WarningDots count={item.sequence} suspended={item.suspended} />
                  <span>{t("{n} od 3", { n: item.sequence })}</span>
                </span>,
                t("Opomena"),
              ],
              [t(moderationRules[item.rule]), t("Pravilo")],
              [t(warningSources[item.source]), t("Ko je utvrdio")],
              [
                <span key="d" className={kit.quiet}>
                  {localDate(item.issuedAt, locale)}
                </span>,
                t("Datum"),
              ],
            ],
          }))}
        />
      )}
      {(initial.page > 0 || initial.hasMore) && (
        <nav className={kit.pager} aria-label={t("Stranice")}>
          {initial.page > 0 && (
            <Link
              className="button button-small"
              href={pageHref(initial.page - 1, initial.query)}
              prefetch={false}
            >
              {t("Prethodna")}
            </Link>
          )}
          {initial.hasMore && (
            <Link
              className="button button-small"
              href={pageHref(initial.page + 1, initial.query)}
              prefetch={false}
            >
              {t("Sljedeća")}
            </Link>
          )}
        </nav>
      )}
      <SidePanel
        open={open !== null}
        label={t("Opomena")}
        onClose={() => setShown(null)}
        onPrevious={index > 0 ? () => setShown(items[index - 1]?.id ?? null) : null}
        onNext={
          index >= 0 && index < items.length - 1
            ? () => setShown(items[index + 1]?.id ?? null)
            : null
        }
        footer={
          open ? (
            <Link
              className="button button-ink"
              href={`${accountWarningsPath(open.ownerId)}?opomena=${encodeURIComponent(open.id)}`}
              prefetch={false}
            >
              {t("Sve opomene naloga")}
            </Link>
          ) : undefined
        }
      >
        {open && (
          <div className={look.panel}>
            <WarningDots count={open.sequence} suspended={open.suspended} />
            <h2>{t("Opomena {count} od 3", { count: open.sequence })}</h2>
            <p className={kit.quiet} dir="auto">
              {open.businessTitle}
            </p>
            <Facts
              rows={[
                [t("Djelatnost"), <bdi key="d">{open.businessTitle}</bdi>],
                [
                  t("Vlasnik"),
                  open.ownerName ? (
                    <bdi key="o">{open.ownerName}</bdi>
                  ) : (
                    t("Nalog vlasnika je obrisan")
                  ),
                ],
                [t("Pravilo"), t(moderationRules[open.rule])],
                [t("Ko je utvrdio"), t(warningSources[open.source])],
                [t("Datum"), localDate(open.issuedAt, locale)],
              ]}
            />
            <h3>{t("Šta je utvrđeno")}</h3>
            <p className={kit.quote} dir="auto">
              {open.finding}
            </p>
            {open.suspended && (
              <Note tone="error" icon="warning">
                {t("Djelatnost je suspendovana trećom opomenom.")}
              </Note>
            )}
          </div>
        )}
      </SidePanel>
    </AdminScreen>
  );
}
