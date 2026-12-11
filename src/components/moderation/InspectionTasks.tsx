import Link from "next/link";
import type { CSSProperties } from "react";
import { localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import {
  findingKinds,
  type InspectionTask,
  inspectionTaskPath,
  moderationRules,
} from "../../lib/moderation";
import { getLocale, getTranslator } from "../../server/i18n";
import { AdminScreen, Chip, Empty, State } from "../admin/AdminKit";
import kit from "../admin/kit.module.css";
import { Icon } from "../Icon";
import styles from "./inspection.module.css";

export const taskStates = {
  assigned: msg("Čeka nalaz"),
  reported: msg("Nalaz poslan"),
  warned: msg("Opomena data"),
  closed: msg("Zatvoreno"),
} as const;

/** The mark at the head of every inspector's screen: who gave this account its role. */
export async function InspectorBadge() {
  const t = await getTranslator();
  return (
    <p className={styles.badgeRow}>
      <Chip icon="shield">{t("Inspektor · oznaku dodijelila administracija")}</Chip>
    </p>
  );
}

const tones = ["--ton-cijan", "--ton-plava", "--ton-limeta", "--ton-orhideja", "--ton-lavanda"];
/** One colour per business, so the cards differ without a photo (the task carries none). */
function toneOf(id: string) {
  let sum = 0;
  for (const char of id) sum = (sum + char.charCodeAt(0)) % 997;
  return `var(${tones[sum % tones.length]})`;
}

/**
 * The inspector's tasks (prototype v5 "inspekcija"): the open ones first, then the findings
 * already sent, each as a card. A task names the business, its address and the rule; never who
 * reported it.
 */
export async function InspectionTasks({ tasks }: { tasks: InspectionTask[] }) {
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  const open = tasks.filter((task) => task.status === "assigned");
  const sent = tasks.filter((task) => task.status !== "assigned");
  const card = (task: InspectionTask) => (
    <Link key={task.id} className={styles.card} href={inspectionTaskPath(task.id)} prefetch={false}>
      <span
        className={styles.tile}
        style={{ "--tone": toneOf(task.businessTitle) } as CSSProperties}
        aria-hidden="true"
      >
        <Icon name="shop" />
      </span>
      <span className={styles.cardText}>
        <b dir="auto">{task.businessTitle}</b>
        {(task.addressLine || task.city) && (
          <span dir="auto">{[task.addressLine, task.city].filter(Boolean).join(", ")}</span>
        )}
        <span>
          {t("{pravilo}, dodijeljeno {datum}", {
            pravilo: t(moderationRules[task.rule]),
            datum: localDate(task.assignedAt, locale),
          })}
          {task.finding && ` · ${t(findingKinds[task.finding])}`}
        </span>
        <span>
          <State tone={task.status === "assigned" ? "wait" : "ok"}>
            {t(taskStates[task.status])}
          </State>
        </span>
      </span>
    </Link>
  );
  return (
    <AdminScreen
      title={t("Zadaci")}
      description={t("Provjere koje ti šalje administracija.")}
      backHref="/nalog"
      backLabel={t("Nazad")}
      design="inspection-tasks"
    >
      <InspectorBadge />
      <section className={styles.section} aria-labelledby="otvoreni-zadaci">
        <h2 id="otvoreni-zadaci">{t("Otvoreni zadaci")}</h2>
        {open.length ? (
          <div className={styles.cards}>{open.map(card)}</div>
        ) : (
          <Empty
            icon="shield"
            heading="h3"
            title={t("Nemaš otvorenih zadataka.")}
            text={t("Kad ti administracija pošalje zadatak, stoji ovdje.")}
          />
        )}
      </section>
      <section className={styles.section} aria-labelledby="poslani-nalazi">
        <h2 id="poslani-nalazi">{t("Poslani nalazi")}</h2>
        {sent.length ? (
          <div className={styles.cards}>{sent.map(card)}</div>
        ) : (
          <p className={kit.quiet}>{t("Još nisi poslao nijedan nalaz.")}</p>
        )}
      </section>
      <p className={`${kit.quiet} ${styles.foot}`}>
        {t("Zadatke šalje administracija. Ne najavljuj posjetu, a nalaz pošalji odmah nakon nje.")}
      </p>
    </AdminScreen>
  );
}
