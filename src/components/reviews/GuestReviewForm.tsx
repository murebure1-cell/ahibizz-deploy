"use client";
import { useId, useState } from "react";
import { msg } from "../../lib/i18n/translate";
import {
  type GuestReviewField,
  type ReviewsApi,
  ReviewsClientError,
  readGuestReview,
  reviewToday,
} from "../../lib/reviews";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./business-reviews.module.css";
import { ReviewFields } from "./ReviewFields";

const fieldErrors: Record<GuestReviewField, string> = {
  name: msg("Upiši ime i prezime."),
  email: msg("Upiši ispravnu email adresu."),
  rating: msg("Odaberi ocjenu."),
  text: msg("Opis mora imati najmanje 40 znakova."),
  visitDate: msg("Upiši datum posjete, najkasnije danas."),
};

function failure(error: unknown) {
  if (error instanceof ReviewsClientError) {
    if (error.status === 429) return msg("Pokušaj ponovo kasnije.");
    if (error.code === "INVALID_REVIEW_INPUT") return msg("Provjeri polja i pokušaj ponovo.");
    if (error.code === "BUSINESS_NOT_FOUND")
      return msg("Ova djelatnost trenutno ne prima recenzije.");
  }
  return msg("Recenzije trenutno nisu dostupne. Pokušaj ponovo.");
}

/**
 * A review from a guest without an account (R1 on the board). The review is stored unpublished;
 * we e-mail a link, and it is published once the guest opens it. The address is never shown. A
 * proof is sent right after the review with the one-time token from the answer, kept in memory.
 */
export function GuestReviewForm({ businessId, api }: { businessId: string; api: ReviewsApi }) {
  const { t } = useI18n();
  const id = useId();
  const today = reviewToday();
  const [rating, setRating] = useState(5);
  const [text, setText] = useState("");
  const [visitDate, setVisitDate] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<"" | "sent" | "proof-failed">("");

  async function submit() {
    if (busy) return;
    const read = readGuestReview({ name, email, rating, text, visitDate }, today);
    if (!read.ok) {
      // The first refused field in the order the form shows them.
      const order: GuestReviewField[] = ["rating", "text", "visitDate", "name", "email"];
      setError(t(fieldErrors[order.find((field) => read.fields.includes(field)) ?? "text"]));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const answer = await api.guest(businessId, read.value);
      let proofSent = true;
      if (proof && answer.uploadToken) {
        try {
          await api.proof(proof, { uploadToken: answer.uploadToken });
        } catch {
          proofSent = false;
        }
      }
      setSent(proofSent ? "sent" : "proof-failed");
    } catch (caught) {
      setError(t(failure(caught)));
    } finally {
      setBusy(false);
    }
  }

  if (sent)
    return (
      <div className={styles.form}>
        <h3>{t("Napiši recenziju")}</h3>
        <p role="status" className={styles.notice}>
          {t("Provjeri email i otvori link da se recenzija objavi.")}
        </p>
        {sent === "proof-failed" && (
          <p className={styles.error}>{t("Recenzija je poslana, ali dokaz nije sačuvan.")}</p>
        )}
      </div>
    );
  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h3>{t("Napiši recenziju")}</h3>
      <ReviewFields
        id={id}
        rating={rating}
        onRating={setRating}
        text={text}
        onText={setText}
        visitDate={visitDate}
        onVisitDate={setVisitDate}
        today={today}
        proof={proof}
        onProof={setProof}
        disabled={busy}
      />
      <label className={styles.field}>
        {t("Ime i prezime")}
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="name"
          maxLength={80}
          required
          disabled={busy}
        />
      </label>
      <label className={styles.field}>
        {t("Email (ne objavljuje se)")}
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          maxLength={254}
          required
          disabled={busy}
        />
      </label>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={styles.primary}>
        {t("Pošalji recenziju")}
      </button>
      <p className={styles.hint}>
        {t("Bez naloga: šaljemo link na email, a recenzija se objavljuje kad ga otvoriš.")}
      </p>
    </form>
  );
}
