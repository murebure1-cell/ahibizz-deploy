import Link from "next/link";
import type { ReactNode } from "react";
import { PanelFace, panel } from "../ui/Panel";
import styles from "./reports.module.css";

/** The classes of a case, for its card, its quote and its buttons. */
export const caseStyles = styles;

/** The top of a case: who or what it is about, a quieter line, and where it leads. */
export function CaseHead({
  person,
  title,
  sub,
  href,
  link,
}: {
  /** A person's name puts her initials before it. */
  person?: string;
  title: ReactNode;
  sub: ReactNode;
  href: string;
  link: string;
}) {
  return (
    <header className={styles.head}>
      <div className={styles.who}>
        {person && <PanelFace name={person} size={48} />}
        <div>
          <h2 dir="auto">{title}</h2>
          <p>{sub}</p>
        </div>
      </div>
      <Link className={panel.link} href={href} prefetch={false}>
        {link}
      </Link>
    </header>
  );
}

/** What it is, and the words of the one who wrote it. */
export function CaseWords({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className={styles.words}>
      <h3 dir="auto">{title}</h3>
      {children && <p dir="auto">{children}</p>}
    </div>
  );
}
