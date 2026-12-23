import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminScreen, AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { PanelGroup, PanelLight, panel } from "../../../../components/ui/Panel";
import { adminMailPath, systemBack } from "../../../../lib/admin-navigation";
import { administrator } from "../../../../server/administrator";
import { authOrigin } from "../../../../server/auth/config";
import { mailExamples } from "../../../../server/mail/examples";
import { emailPreviewDocument } from "../../../../server/mail/preview";
import { requireOpen } from "../../../../server/opening-gate";
import styles from "./email.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pregled emailova", robots: { index: false, follow: false } };

export default async function AdminMailPage({
  searchParams,
}: {
  searchParams: Promise<{ primjer?: string | string[] }>;
}) {
  await requireOpen();
  if (!(await administrator(adminMailPath)))
    return <AdminUnavailable title="Pregled emailova" back={systemBack} />;

  const { primjer } = await searchParams;
  const selected = mailExamples.find((example) => example.id === primjer) ?? mailExamples[0];
  if (!selected) notFound();
  const origin = authOrigin(
    process.env.BETTER_AUTH_URL ?? "",
    process.env.NODE_ENV === "production",
  );
  const email = selected.render(origin);
  const groups = [...new Set(mailExamples.map((example) => example.group))].map((group) => ({
    group,
    mails: mailExamples.filter((item) => item.group === group),
  }));

  return (
    <AdminScreen title="Pregled emailova" back={systemBack}>
      <div className={panel.narrow}>
        <Form action={adminMailPath} scroll={false} className={styles.picker}>
          <label className={panel.srOnly} htmlFor="mail-example">
            Vrsta emaila
          </label>
          <select id="mail-example" name="primjer" key={selected.id} defaultValue={selected.id}>
            {groups.map(({ group, mails }) => (
              <optgroup key={group} label={group}>
                {mails.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <button type="submit" className={panel.main}>
            Prikaži
          </button>
        </Form>
      </div>

      <div className={styles.split}>
        <nav className={panel.wide} aria-label="Svi emailovi">
          <div className={styles.list}>
            {groups.map(({ group, mails }) => (
              <PanelGroup key={group} title={group}>
                {mails.map((item) => (
                  <Link
                    key={item.id}
                    href={`${adminMailPath}?primjer=${encodeURIComponent(item.id)}`}
                    scroll={false}
                    prefetch={false}
                    className={panel.item}
                    aria-current={item.id === selected.id ? "true" : undefined}
                  >
                    <span className={styles.name}>{item.label}</span>
                    {!item.active && <span className={panel.itemEnd}>ne šalje se</span>}
                  </Link>
                ))}
              </PanelGroup>
            ))}
          </div>
        </nav>
        <section className={styles.preview} aria-labelledby="email-subject">
          <header className={styles.subject}>
            <div>
              <span>Predmet</span>
              <h2 id="email-subject">{email.subject}</h2>
            </div>
            {selected.active ? <PanelLight>Šalje se</PanelLight> : "Ne šalje se"}
          </header>
          <fieldset className={styles.devices}>
            <legend className={panel.srOnly}>Širina pregleda</legend>
            <label>
              <input type="radio" name="device" value="desktop" defaultChecked />
              <span>Računar</span>
            </label>
            <label>
              <input type="radio" name="device" value="phone" />
              <span>Telefon</span>
            </label>
          </fieldset>
          <iframe
            key={selected.id}
            title={`Pregled emaila · ${email.subject}`}
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={emailPreviewDocument(email.html, origin)}
          />
          <details className={styles.plain}>
            <summary>Tekstualna verzija</summary>
            <pre>{email.text}</pre>
          </details>
        </section>
      </div>
    </AdminScreen>
  );
}
