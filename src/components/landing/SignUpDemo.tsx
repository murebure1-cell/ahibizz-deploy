import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { getTranslator } from "../../server/i18n";
import { AhiLogo } from "../brand/AhiLogo";
import { Icon } from "../Icon";
import { rich } from "../i18n/Rich";
import { heroMockCards, heroMockChips, signUpSample } from "./hero-mock-fixture";
import styles from "./landing-signup.module.css";

/** A typed field: each character appears on its own, `step` ms after the one before. */
function Typed({ text, from, step }: { text: string; from: number; step: number }) {
  return (
    <span
      className={styles.typed}
      style={{ "--from": `${from}ms`, "--step": `${step}ms` } as CSSProperties}
    >
      {Array.from(text).map((char, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: A letter may repeat; its place is its identity.
        <span className={styles.char} key={index} style={{ "--ch": index } as CSSProperties}>
          {char === " " ? " " : char}
        </span>
      ))}
    </span>
  );
}

function Field({
  label,
  focus,
  children,
}: {
  label: string;
  focus: string | undefined;
  children: ReactNode;
}) {
  return (
    <span className={styles.field}>
      <span className={styles.label}>{label}</span>
      <span className={styles.input}>
        <span className={`${styles.focus} ${focus}`} />
        {children}
      </span>
    </span>
  );
}

/** The round check the demo marks a finished step with. */
function Done({ className }: { className?: string }) {
  return (
    <span className={`${styles.done}${className ? ` ${className}` : ""}`}>
      <Icon name="check" />
    </span>
  );
}

/** The ring a tap leaves on a button. */
function Tap({ className }: { className: string | undefined }) {
  return <span className={`${styles.tap} ${className}`} aria-hidden="true" />;
}

/**
 * The screen inside the heading's phone (WebPocetna and WebPocetnaMobilna, approved on
 * 2026-11-30): a 16-second loop of joining AhiBizz. A made-up person types her name, e-mail and
 * password and taps "Registruj se"; the confirmation mail arrives and is confirmed; the account
 * waits for approval and is approved; "Uđi u AhiBizz" opens the directory home, whose cards
 * rise. Only opacity, transform and clip-path move, all in CSS.
 *
 * A picture, not a form: nothing here can be pressed, and the whole phone is hidden from
 * assistive technology. At rest, under reduced motion and while the loop waits off screen
 * (LandingReveal, `data-reveal="loop"`) the home screen stands alone.
 */
export async function SignUpDemo() {
  const t = await getTranslator();
  return (
    <div className={styles.screen} data-reveal="loop">
      <div className={`${styles.layer} ${styles.join}`}>
        <div className={styles.cover}>
          <Image src={signUpSample.cover} alt="" width={280} height={104} unoptimized />
          <span className={styles.coverFade} />
          <AhiLogo className={styles.coverLogo} decorative />
        </div>
        <div className={styles.joinHead}>
          <span className={styles.joinTitle}>{t("Napravi nalog.")}</span>
          <span className={styles.small}>{t("Nove naloge odobrava administrator.")}</span>
        </div>
        <div className={styles.form}>
          <Field label={t("Ime i prezime")} focus={styles.focusName}>
            <Typed text={signUpSample.name} from={860} step={85} />
          </Field>
          <Field label={t("Email")} focus={styles.focusMail}>
            <Typed text={signUpSample.email} from={2700} step={72} />
          </Field>
          <Field label={t("Lozinka")} focus={styles.focusPassword}>
            <span className={styles.dots}>
              <Typed text={"•".repeat(12)} from={4440} step={42} />
            </span>
          </Field>
          <span className={styles.consent}>
            <span className={styles.box}>
              <span className={styles.tick}>
                <Icon name="check" />
              </span>
            </span>
            <span>
              {rich(t("Prihvatam {rules} i {privacy}."), {
                rules: <b>{t("Pravilnik")}</b>,
                privacy: <b>{t("Pravila privatnosti")}</b>,
              })}
            </span>
          </span>
          <span className={`${styles.button} ${styles.pressJoin}`}>
            {t("Registruj se")}
            <Tap className={styles.tapJoin} />
          </span>
        </div>
        <div className={styles.or}>
          <span />
          {t("ili")}
          <span />
        </div>
        <span className={styles.google}>
          <span>G</span>
          {t("Nastavi s Googleom")}
        </span>
      </div>

      <div className={`${styles.layer} ${styles.padded} ${styles.mail}`}>
        <AhiLogo className={styles.logo} decorative />
        <span className={styles.badge}>
          <Icon name="mail" />
        </span>
        <span className={styles.title}>{t("Provjeri svoj email")}</span>
        <span className={styles.text}>
          {t("Poslali smo ti link na {email}. Otvori ga da potvrdiš adresu.", {
            email: signUpSample.email,
          })}
        </span>
        <div className={styles.letter}>
          <span className={styles.letterHead}>
            <span className={styles.letterIcon}>
              <Icon name="mail" />
            </span>
            <b>AhiBizz</b>
            <span className={styles.grow} />
            {t("sada")}
          </span>
          <span className={styles.letterTitle}>{t("Potvrdi svoj email")}</span>
          <span className={styles.letterText}>{t("Klikni na dugme da potvrdiš adresu.")}</span>
          <span className={`${styles.button} ${styles.buttonSmall} ${styles.pressMail}`}>
            {t("Potvrdi email")}
            <Tap className={styles.tapMail} />
          </span>
        </div>
        <span className={styles.confirmed}>
          <Done />
          {t("Email je potvrđen")}
        </span>
      </div>

      <div className={`${styles.layer} ${styles.padded} ${styles.wait}`}>
        <AhiLogo className={styles.logo} decorative />
        <span className={styles.badgeSwap}>
          <span className={`${styles.badgeWaiting} ${styles.before}`}>
            <Icon name="clock" />
          </span>
          <span className={`${styles.badgeDone} ${styles.after}`}>
            <Icon name="check" />
          </span>
        </span>
        <span className={styles.swapTitle}>
          <span className={styles.before}>{t("Nalog čeka odobrenje")}</span>
          <span className={styles.after}>{t("Nalog je odobren")}</span>
        </span>
        <span className={styles.swapText}>
          <span className={styles.before}>
            {t("Administrator pregleda svaku registraciju. Javit ćemo ti na email.")}
          </span>
          <span className={styles.after}>{t("Sve je spremno. Možeš ući u AhiBizz.")}</span>
        </span>
        <div className={styles.steps}>
          <span>
            <span className={styles.stepName}>{t("Registracija je poslana")}</span>
            <Done />
          </span>
          <span>
            <span className={styles.stepName}>{t("Email je potvrđen")}</span>
            <Done />
          </span>
          <span>
            <span className={styles.stepName}>{t("Odobrenje administratora")}</span>
            <span className={styles.stepState}>
              <span className={styles.pending}>{t("U toku")}</span>
              <Done className={styles.approved} />
            </span>
          </span>
        </div>
        <span className={styles.enter}>
          <span className={`${styles.button} ${styles.pressEnter}`}>
            <Icon name="chevron" />
            {t("Uđi u AhiBizz")}
            <Tap className={styles.tapEnter} />
          </span>
        </span>
      </div>

      <div className={`${styles.layer} ${styles.home}`}>
        <div className={styles.homeBar}>
          <AhiLogo className={styles.homeLogo} decorative />
          <span className={styles.avatar} />
        </div>
        <span className={styles.homeTitle}>{t("Šta tražiš danas?")}</span>
        <span className={styles.search}>
          <Icon name="search" />
          {t("Restoran, frizer, apartman…")}
        </span>
        <div className={styles.chips}>
          {heroMockChips.map((chip) => (
            <span key={chip}>{t(chip)}</span>
          ))}
        </div>
        <div className={styles.grid}>
          {heroMockCards.map((card, index) => (
            <div
              className={styles.tile}
              key={card.name}
              style={{ "--tile": index } as CSSProperties}
            >
              <Image src={card.photo} alt="" width={258} height={184} unoptimized />
              <span>
                <b>{card.name}</b>
                <small>{card.line.map((part) => t(part)).join(" · ")}</small>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
