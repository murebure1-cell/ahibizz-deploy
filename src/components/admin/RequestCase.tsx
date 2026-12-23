import Link from "next/link";
import type { ReactNode } from "react";
import { adminBusinessPath, memberCardPath } from "../../lib/admin-navigation";
import { recentDay } from "../../lib/display-date";
import { helpTicketLabel, helpTopicContent, helpTopicIds } from "../../lib/help-center";
import { warningRedirectPath } from "../../lib/moderation";
import { reelPath } from "../../lib/reel-navigation";
import { supportCaseTitle } from "../../lib/support-requests";
import { contentTextOverrides } from "../../server/content-texts";
import type { OpenSupportRequest } from "../../server/support-requests";
import { panel } from "../ui/Panel";
import { AnswerForm } from "./AnswerForm";
import { CaseHead, CaseWords, caseStyles } from "./CaseCard";
import { VerifyProfile } from "./OpenedReport";
import {
  closeRequest,
  eraseAccount,
  hideJobAd,
  hidePartnerRating,
  removeReelComment,
} from "./report-actions";

type Case = { item: OpenSupportRequest; operatorId: string };

/** One request of a signed-in person: a question, a profile to verify, an account to erase, a report. */
export async function RequestCase({ item, operatorId }: Case) {
  const changed = await contentTextOverrides("bs");
  return (
    <article className={panel.card}>
      <CaseHead
        person={item.name}
        title={item.name}
        sub={`${item.email} · registracija ${recentDay(item.registeredAt, new Date(), "bs")}`}
        href={memberCardPath(item.actorId)}
        link="Kartica člana"
      />
      {item.subject === "help" ? (
        <>
          <CaseWords title={helpTicketLabel(item.reference)}>{item.details}</CaseWords>
          <AnswerForm
            key={item.id}
            id={item.id}
            operatorId={operatorId}
            ready={helpTopicIds.map((id) => {
              const { question, answer } = helpTopicContent(id);
              return { question: changed[question] ?? question, answer: changed[answer] ?? answer };
            })}
          />
        </>
      ) : item.subject === "verification" ? (
        <>
          <CaseWords title="Traži verifikaciju profila">{item.details}</CaseWords>
          <div className={caseStyles.actions}>
            <VerifyProfile operatorId={operatorId} id={item.reference} />
            <Step action={closeRequest} item={item} operatorId={operatorId}>
              <button type="submit" className={panel.quiet}>
                Zatvori bez odluke
              </button>
            </Step>
          </div>
        </>
      ) : item.subject === "deletion" ? (
        <>
          <CaseWords title="Traži brisanje naloga">{item.details}</CaseWords>
          <p className={panel.note}>
            Provjeri vlasništvo naloga. Brisanje trajno uklanja pristup i lične podatke. Ostaje
            evidencija potvrđenih uplata i ovog zahtjeva.
          </p>
          <Step
            action={eraseAccount}
            item={item}
            operatorId={operatorId}
            className={caseStyles.form}
          >
            <label className={caseStyles.answer}>
              <span>Za potvrdu upiši email naloga</span>
              <input
                className={panel.input}
                name="confirmation"
                type="email"
                autoComplete="off"
                maxLength={254}
                required
              />
            </label>
            <div className={caseStyles.actions}>
              <button type="submit" className={panel.danger}>
                Trajno obriši nalog
              </button>
            </div>
          </Step>
        </>
      ) : (
        <Report item={item} operatorId={operatorId} />
      )}
    </article>
  );
}

/** One step of a case as a form: bound to the operator and to this request. */
function Step({
  action,
  item,
  operatorId,
  fields = {},
  className,
  children,
}: Case & {
  action: (form: FormData) => Promise<void>;
  fields?: Record<string, string>;
  className?: string;
  children: ReactNode;
}) {
  return (
    <form action={action} className={className}>
      <input type="hidden" name="operator" value={operatorId} />
      <input type="hidden" name="id" value={item.id} />
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
    </form>
  );
}

/** What was reported: its name, its words where it has them, and where it stands. */
function reported(item: OpenSupportRequest): {
  name?: string;
  text?: string | null;
  href?: string;
  link?: string;
  /** Said instead of a step when it is already out of sight. */
  gone?: string;
} {
  switch (item.subject) {
    case "warning":
      return {
        name: item.warning
          ? `${item.warning.title} · Opomena ${item.warning.sequence} od 3`
          : undefined,
        href: warningRedirectPath(item.reference),
        link: "Otvori opomene djelatnosti",
      };
    case "review":
      return item.review
        ? {
            name: `${item.review.title} · ${item.review.rating}★`,
            text: item.review.text,
            href: `/djelatnosti/${item.review.businessId}`,
            link: "Otvori djelatnost s recenzijom",
          }
        : {};
    case "reel":
      return { href: reelPath(item.reference), link: "Otvori prijavljeni Reel" };
    case "reel_comment":
      return item.reelComment
        ? {
            name: item.reelComment.title,
            text: item.reelComment.text,
            href: reelPath(item.reelComment.reelId),
            link: "Otvori Reel",
          }
        : { gone: "Komentar je uklonjen." };
    case "job_ad":
      return item.job
        ? {
            name: item.job.title,
            text: item.job.text,
            gone: item.job.hidden ? "Oglas je sakriven." : undefined,
          }
        : {};
    case "partner_rating":
      return item.partnerRating
        ? {
            name: item.partnerRating.title,
            text: item.partnerRating.text,
            gone: item.partnerRating.hidden ? "Ocjena je sakrivena." : undefined,
          }
        : {};
    default:
      return item.about
        ? {
            name: item.about.name,
            text: item.job?.text,
            href:
              item.subject === "business"
                ? adminBusinessPath(item.about.id)
                : memberCardPath(item.about.id),
            link: item.subject === "business" ? "Otvori djelatnost" : "Kartica prijavljene osobe",
          }
        : { name: item.job?.title, text: item.job?.text };
  }
}

function Report({ item, operatorId }: Case) {
  const { name, text, href, link, gone } = reported(item);
  const shared = { item, operatorId };
  return (
    <>
      <CaseWords title={supportCaseTitle(item.subject, item.name)}>{item.details}</CaseWords>
      {(name || text || href || gone) && (
        <blockquote className={caseStyles.quote}>
          {name && <p dir="auto">{name}</p>}
          {text && <p dir="auto">{text}</p>}
          {gone && <p>{gone}</p>}
          {href && (
            <Link className={panel.link} href={href} prefetch={false}>
              {link}
            </Link>
          )}
        </blockquote>
      )}
      <div className={caseStyles.actions}>
        {item.job?.adId && !item.job.hidden && (
          <Step {...shared} action={hideJobAd} fields={{ ad: item.job.adId }}>
            <button type="submit" className={panel.danger}>
              Sakrij oglas
            </button>
          </Step>
        )}
        {item.partnerRating && !item.partnerRating.hidden && (
          <Step
            {...shared}
            action={hidePartnerRating}
            fields={{
              partnership: item.partnerRating.partnershipId,
              rater: item.partnerRating.raterBusinessId,
            }}
          >
            <button type="submit" className={panel.danger}>
              Sakrij ocjenu
            </button>
          </Step>
        )}
        {item.reelComment && (
          <Step
            {...shared}
            action={removeReelComment}
            fields={{ reel: item.reelComment.reelId, comment: item.reelComment.commentId }}
          >
            <button type="submit" className={panel.danger}>
              Ukloni komentar
            </button>
          </Step>
        )}
        <Step {...shared} action={closeRequest}>
          <button type="submit" className={panel.main}>
            Označi kao riješeno
          </button>
        </Step>
      </div>
    </>
  );
}
