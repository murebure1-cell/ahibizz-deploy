"use client";

import { useState } from "react";
import { DotCharacter } from "../../brand/DotCharacter";
import { Icon } from "../../Icon";
import { useT } from "../../i18n/LocaleProvider";
import { Sheet } from "../../ui/Sheet";
import { HomeAskDot } from "./HomeAskDot";
import styles from "./web-home.module.css";

/**
 * "Pitaj AhiDota" on the phone home (owner, 2026-12-06: the whole card under the search was too
 * much): one quiet row under the search; the conversation opens in a sheet when it is pressed.
 */
export function HomePhoneDot({ accountId }: { accountId: string | null }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={styles.phoneDot} onClick={() => setOpen(true)}>
        <DotCharacter className={styles.phoneDotFigure} mood="idle" />
        <span className={styles.phoneDotText}>
          <strong>{t("Pitaj AhiDota")}</strong>
          <span>{t("Napiši AhiDotu…")}</span>
        </span>
        <Icon name="chevron" aria-hidden="true" />
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={t("Pitaj AhiDota")}
        closeLabel={t("Zatvori")}
      >
        {open && <HomeAskDot accountId={accountId} plain />}
      </Sheet>
    </>
  );
}

/** The row's room while the account is read, so the page below does not jump when it comes. */
export function HomePhoneDotPending() {
  return <div className={styles.phoneDotPending} aria-hidden="true" />;
}
