"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useT } from "../i18n/LocaleProvider";
import { Pills } from "./AdminKit";
import { type BannerList, bannerListHref, bannerLists } from "./sponsored-lists";

/**
 * Sponzorisano's pills (prototype v5 "naslovna/sponzorisano", owner 2026-12-11): waiting,
 * approved and rejected, each with its count. A pill opens its list by address, so the server
 * reads it again and the list can be linked to.
 */
export function BannerStatePills({
  value,
  counts,
}: {
  value: BannerList;
  counts: Record<BannerList, number>;
}) {
  const t = useT();
  const router = useRouter();
  const [, start] = useTransition();
  return (
    <Pills
      label={t("Stanje banera")}
      value={value}
      items={bannerLists.map((item) => ({
        id: item.id,
        label: t(item.label),
        count: counts[item.id],
      }))}
      onChange={(next) => start(() => router.push(bannerListHref(next)))}
    />
  );
}
