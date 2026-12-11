import Form from "next/form";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminScreen, Note } from "../../../../components/admin/AdminKit";
import kit from "../../../../components/admin/kit.module.css";
import { adminMailPath } from "../../../../lib/admin-navigation";
import { readEligibleNavigationRole } from "../../../../lib/session-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../../server/auth/accounts";
import { authOrigin } from "../../../../server/auth/config";
import { getTranslator } from "../../../../server/i18n";
import { mailExamples } from "../../../../server/mail/examples";
import { emailPreviewDocument } from "../../../../server/mail/preview";
import { requireOpen } from "../../../../server/opening-gate";
import styles from "./email.module.css";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const t = await getTranslator();
  return { title: t("Email poruke"), robots: { index: false, follow: false } };
}

/**
 * "Email poruke" (prototype v5 "ostalo/emailovi"): every e-mail the app sends, as its person
 * reads it. On a computer the kinds stand in a list beside the preview; on a phone in a choice
 * above it. Nothing here sends anything.
 */
export default async function AdminMailPage({
  searchParams,
}: {
  searchParams: Promise<{ primjer?: string | string[] }>;
}) {
  await requireOpen();
  const t = await getTranslator();
  const login = `/prijava?nastavi=${encodeURIComponent(adminMailPath)}`;
  let profile: SafeAccountProfile | undefined;
  try {
    const service = getAccountService();
    if (service) profile = await service.read(await headers());
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status)) redirect(login);
  }
  if (profile && readEligibleNavigationRole(profile) !== "owner") redirect("/nalog");
  if (!profile) {
    return (
      <AdminScreen title={t("Email poruke")} backHref="/administracija" backLabel={t("Nazad")}>
        <Note tone="error" icon="warning" role="alert">
          {t("Administracija trenutno nije dostupna.")}
        </Note>
        <p className={kit.spaced}>
          <Link className={kit.textLink} href={login} prefetch={false}>
            {t("Na prijavu")}
          </Link>
        </p>
      </AdminScreen>
    );
  }

  const { primjer } = await searchParams;
  const selected = mailExamples.find((example) => example.id === primjer) ?? mailExamples[0];
  if (!selected) notFound();
  const origin = authOrigin(
    process.env.BETTER_AUTH_URL ?? "",
    process.env.NODE_ENV === "production",
  );
  const email = selected.render(origin);
  const groups = [...new Set(mailExamples.map((example) => example.group))];

  return (
    <AdminScreen title={t("Email poruke")}>
      <div className={styles.layout}>
        <nav className={styles.list} aria-label={t("Vrsta poruke")}>
          {groups.map((group) => (
            <div key={group} className={styles.group}>
              <p className={styles.groupName}>{t(group)}</p>
              {mailExamples
                .filter((item) => item.group === group)
                .map((item) => (
                  <Link
                    key={item.id}
                    href={`${adminMailPath}?primjer=${encodeURIComponent(item.id)}`}
                    aria-current={item.id === selected.id ? "page" : undefined}
                    scroll={false}
                    prefetch={false}
                  >
                    <b dir="auto">{t(item.label)}</b>
                    <span>{item.active ? t("Aktivno slanje") : t("Predložak")}</span>
                  </Link>
                ))}
            </div>
          ))}
        </nav>

        <div className={styles.main}>
          <Form action={adminMailPath} scroll={false} className={styles.picker}>
            <label className={kit.fieldLabel} htmlFor="mail-example">
              {t("Vrsta poruke")}
            </label>
            <div className={styles.controls}>
              <select
                className={kit.input}
                id="mail-example"
                name="primjer"
                key={selected.id}
                defaultValue={selected.id}
              >
                {groups.map((group) => (
                  <optgroup key={group} label={t(group)}>
                    {mailExamples
                      .filter((item) => item.group === group)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {t(item.label)}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              <button className="button" type="submit">
                {t("Prikaži")}
              </button>
            </div>
          </Form>

          <section className={styles.preview} aria-labelledby="email-subject">
            <header className={styles.subject}>
              <div>
                <h2 id="email-subject" dir="auto">
                  {t(selected.label)}
                </h2>
                <p className={kit.quiet} dir="auto">
                  {t("Predmet: {predmet}", { predmet: email.subject })}
                </p>
              </div>
              <span className={selected.active ? styles.active : styles.draft}>
                {selected.active ? t("Aktivno slanje") : t("Predložak")}
              </span>
            </header>
            <fieldset className={styles.devices}>
              <legend className={kit.sr}>{t("Širina pregleda")}</legend>
              <label>
                <input type="radio" name="device" value="desktop" defaultChecked />
                <span>{t("Računar")}</span>
              </label>
              <label>
                <input type="radio" name="device" value="phone" />
                <span>{t("Telefon")}</span>
              </label>
            </fieldset>
            <div className={styles.canvas}>
              <iframe
                key={selected.id}
                title={t("Pregled emaila · {predmet}", { predmet: email.subject })}
                sandbox=""
                referrerPolicy="no-referrer"
                srcDoc={emailPreviewDocument(email.html, origin)}
              />
            </div>
            <details className={styles.plain}>
              <summary>{t("Tekstualna verzija")}</summary>
              <pre>{email.text}</pre>
            </details>
            {!selected.active && (
              <p className={kit.quiet}>
                {t("Predložak se šalje samo kad ga administracija pošalje dugmetom.")}
              </p>
            )}
          </section>
        </div>
      </div>
    </AdminScreen>
  );
}
