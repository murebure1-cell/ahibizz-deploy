import Image from "next/image";
import { Fragment, type ReactNode } from "react";
import { businessLimitText, freeThenPriceText, landingSections } from "../../lib/landing";
import { landingSteps } from "../../lib/landing-tour";
import { localNumber } from "../../lib/number-format";
import {
  packageBusinessLimit,
  packageFreeMonths,
  packageIds,
  packageMonthlyPrice,
  packageName,
} from "../../lib/packages";
import { getLocale } from "../../server/i18n";
import { getLandingImage, getLandingTranslator } from "../../server/landing-content";
import { AhiLogo } from "../brand/AhiLogo";
import styles from "./landing-steps.module.css";
import { StepsPlayer } from "./StepsPlayer";
import { TourIcon } from "./tour-icons";

/** Stands in for the gold word while the sentence around it is translated. */
const goldMark = "\u0000";

/**
 * "Kako funkcioniše" on the landing page (WebPocetna za-vlasnike, approved 2026-12-02): five steps
 * beside a phone that shows each one. The steps and the five screens are drawn here, on the
 * server; StepsPlayer only takes the turns (which step is on, whether they play). Prices and
 * limits come from lib/packages.ts; Business is filled into step 3 so it can be gold.
 */
export async function LandingSteps() {
  const [t, locale, image] = await Promise.all([
    getLandingTranslator(),
    getLocale(),
    getLandingImage(),
  ]);
  const km = (amount: number) =>
    t("{amount} KM", {
      amount: localNumber(locale, amount, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    });
  // A free first year has its own words; any other free period names its months.
  const freeText = (free: number, vars: { limit: string; price: string }) => {
    const m = landingSteps.membership;
    if (free === 12) return t(m.freeFirstYear, vars);
    if (free > 0)
      return `${vars.limit} · ${t(freeThenPriceText, { count: free, price: vars.price })}`;
    return t(m.monthly, vars);
  };

  const steps = landingSteps.steps.map((step, index) => {
    const [before, after] =
      index === 2
        ? t(step.text, { business: goldMark }).split(goldMark)
        : [t(step.text), undefined];
    return {
      key: step.title,
      label: t(landingSteps.stepLabel, { count: index + 1 }),
      title: t(step.title),
      body: (
        <>
          <span className={styles.fade}>{before}</span>
          {after !== undefined && (
            <>
              <span className={styles.gold}>{packageName("business")}</span>
              <span className={styles.fade}>{after}</span>
            </>
          )}
        </>
      ),
    };
  });

  return (
    <section
      className={styles.section}
      id={landingSections.owners}
      aria-labelledby={`${landingSections.owners}-naslov`}
    >
      <StepsPlayer
        title={t(landingSteps.title)}
        titleId={`${landingSections.owners}-naslov`}
        steps={steps}
        example={t("Primjer")}
        // A list of elements needs keys, or React warns on every render.
        screens={[
          <Fragment key="account">{accountScreen()}</Fragment>,
          <Fragment key="business">{businessScreen()}</Fragment>,
          <Fragment key="membership">{membershipScreen()}</Fragment>,
          <Fragment key="visible">{visibleScreen()}</Fragment>,
          <Fragment key="messages">{messagesScreen()}</Fragment>,
        ]}
      />
    </section>
  );

  function accountScreen() {
    const a = landingSteps.account;
    const rows = [
      [a.nameLabel, a.name],
      [a.emailLabel, a.email],
    ] as const;
    return (
      <>
        <AhiLogo className={styles.logo} decorative />
        <span className={styles.avatar}>{a.initials}</span>
        <span className={styles.heading}>
          <b>{t(a.greeting, { name: a.firstName })}</b>
          <small>{t(a.lead)}</small>
        </span>
        <span className={styles.facts}>
          {rows.map(([label, value]) => (
            <span className={styles.fact} key={label}>
              <small>{t(label)}</small>
              <b>{value}</b>
            </span>
          ))}
          <span className={styles.fact}>
            <small>{t(a.confirmLabel)}</small>
            <b className={styles.confirmed}>
              <span className={styles.tick}>
                <TourIcon name="check" size={10} stroke={3} />
              </span>
              {t(a.confirmed)}
            </b>
          </span>
          <span className={styles.fact}>
            <small>{t(a.signInLabel)}</small>
            <b>{t(a.signIn)}</b>
          </span>
        </span>
        <span className={styles.spacer} />
        <span className={styles.primary}>
          {t(a.action)}
          <TourIcon className={styles.forward} name="arrow" size={15} stroke={2.2} />
        </span>
        <small className={styles.note}>{t(a.note)}</small>
      </>
    );
  }

  function businessScreen() {
    const b = landingSteps.business;
    return (
      <>
        {screenTitle(t(b.title))}
        {field(t(b.nameLabel), b.name)}
        {field(
          t(b.categoryLabel),
          <>
            {t(b.category)}
            <span className={styles.spacer} />
            <TourIcon className={styles.fieldIcon} name="down" size={14} stroke={2} />
          </>,
        )}
        <span className={styles.field}>
          <small>{t(b.descriptionLabel)}</small>
          <span className={styles.area}>{t(b.description)}</span>
        </span>
        <span className={styles.field}>
          <small>{t(b.photosLabel)}</small>
          <span className={styles.photos}>
            <Image src={image(b.photo)} alt="" width={70} height={70} unoptimized />
            <span className={styles.addPhoto}>
              <TourIcon name="plus" size={20} stroke={2} />
            </span>
            <span className={styles.emptyPhoto}>
              <TourIcon name="plus" size={20} stroke={2} />
            </span>
          </span>
        </span>
        <span className={styles.spacer} />
        <span className={styles.primary}>{t(b.action)}</span>
      </>
    );
  }

  function membershipScreen() {
    const m = landingSteps.membership;
    return (
      <>
        {screenTitle(t(m.title))}
        <small className={styles.lead}>{t(m.lead)}</small>
        {packageIds.map((id, index) => {
          const limit = packageBusinessLimit(id);
          const vars = {
            limit: t(businessLimitText(limit), { count: limit }),
            price: km(packageMonthlyPrice(id)),
          };
          return (
            <span className={styles.choice} key={id} data-on={index === 0 || undefined}>
              <span className={styles.radio}>{index === 0 && <i />}</span>
              <span className={styles.choiceText}>
                <b className={id === "business" ? styles.gold : undefined}>{packageName(id)}</b>
                <small>{freeText(packageFreeMonths(id), vars)}</small>
              </span>
            </span>
          );
        })}
        <span className={styles.included}>
          <small className={styles.caption}>{t(m.includedTitle)}</small>
          {m.included.map((item) => (
            <span className={styles.includedItem} key={item}>
              <TourIcon name="check" size={14} stroke={2.4} />
              {t(item)}
            </span>
          ))}
        </span>
        <span className={styles.spacer} />
        <span className={styles.primary}>{t(m.action)}</span>
      </>
    );
  }

  function visibleScreen() {
    const v = landingSteps.visible;
    return (
      <>
        <span className={styles.done}>
          <TourIcon name="check" size={28} stroke={2.6} />
        </span>
        <b className={styles.bigTitle}>{t(v.title)}</b>
        <small className={styles.lead}>{t(v.text)}</small>
        <span className={styles.listing}>
          <Image
            src={image(landingSteps.business.photo)}
            alt=""
            width={44}
            height={44}
            unoptimized
          />
          <span>
            <b>{v.name}</b>
            <small>{t(v.line)}</small>
          </span>
        </span>
        <span className={styles.miniMap}>
          <svg aria-hidden="true" viewBox="0 0 240 200" preserveAspectRatio="xMidYMid slice">
            <path className={styles.river} d="M-10 150 C50 120 110 175 250 128" />
            <g className={styles.roads}>
              <path d="M40 -10 L72 210" strokeWidth="7" />
              <path d="M-10 70 L250 48" strokeWidth="7" />
              <path d="M182 -10 L160 210" strokeWidth="7" />
              <path d="M-10 168 L250 186" strokeWidth="4" />
              <path d="M110 -10 L118 210" strokeWidth="4" />
              <path d="M72 110 L250 98" strokeWidth="4" />
            </g>
          </svg>
          <i className={styles.otherPin} style={{ left: 30, top: 34 }} />
          <i className={styles.otherPin} style={{ left: 196, top: 22 }} />
          <i className={styles.otherPin} style={{ left: 60, top: 150 }} />
          <i className={styles.otherPin} style={{ left: 206, top: 132 }} />
          <span className={styles.pin}>
            <svg aria-hidden="true" width="24" height="30" viewBox="0 0 26 32">
              <path d="M13 31s11-9.5 11-18A11 11 0 0 0 2 13c0 8.5 11 18 11 18Z" />
              <circle cx="13" cy="13" r="4.2" />
            </svg>
          </span>
          <span className={styles.pinLabel}>{v.name}</span>
        </span>
      </>
    );
  }

  function messagesScreen() {
    const m = landingSteps.messages;
    return (
      <>
        <span className={styles.screenTitle}>
          <span className={styles.back}>
            <TourIcon name="back" size={14} stroke={2.2} />
          </span>
          {t(m.title)}
          <span className={styles.spacer} />
          {m.tabs.map((tab) => (
            <span className={styles.tab} key={tab}>
              {t(tab)}
            </span>
          ))}
        </span>
        <span className={styles.threads}>
          {m.threads.map((thread) => (
            <span
              className={styles.thread}
              key={thread.name}
              data-unread={thread.unread || undefined}
            >
              {thread.photo ? (
                <Image src={image(thread.photo)} alt="" width={36} height={36} unoptimized />
              ) : (
                <span className={styles.initials} data-strong={thread.unread || undefined}>
                  {thread.initials}
                </span>
              )}
              <span className={styles.threadText}>
                <b>
                  {thread.name}
                  <span
                    className={styles.role}
                    data-partner={thread.role === "partner" || undefined}
                  >
                    {t(thread.role === "partner" ? m.partner : m.customer)}
                  </span>
                </b>
                <small>{t(thread.text)}</small>
              </span>
              {thread.unread && <i className={styles.unread} />}
            </span>
          ))}
        </span>
        <small className={styles.caption}>{t(m.appointmentsTitle)}</small>
        <span className={styles.appointment}>
          <span className={styles.calendar}>
            <TourIcon name="calendar" size={17} stroke={2} />
          </span>
          <span className={styles.choiceText}>
            <b>{t(m.appointment.when)}</b>
            <small>{t(m.appointment.who)}</small>
          </span>
          <span className={styles.okChip}>{t(m.confirmed)}</span>
        </span>
        <span className={styles.toast}>
          <span className={styles.calendar}>
            <TourIcon name="message" size={17} stroke={2} />
          </span>
          <span className={styles.choiceText}>
            <b>{t(m.toastTitle)}</b>
            <small>{t(m.toastText)}</small>
          </span>
        </span>
      </>
    );
  }

  function screenTitle(text: string) {
    return (
      <span className={styles.screenTitle}>
        <span className={styles.back}>
          <TourIcon name="back" size={14} stroke={2.2} />
        </span>
        {text}
      </span>
    );
  }

  function field(label: string, children: ReactNode) {
    return (
      <span className={styles.field}>
        <small>{label}</small>
        <span className={styles.input}>{children}</span>
      </span>
    );
  }
}
