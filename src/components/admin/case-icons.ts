import type { AdminCaseKind } from "../../lib/admin-home";
import {
  type PhIconData,
  phBell,
  phBriefcase,
  phChatCircle,
  phEnvelopeSimple,
  phFilmStrip,
  phFlag,
  phMegaphone,
  phPhone,
  phSealCheck,
  phStar,
  phStorefront,
  phTrash,
  phUserPlus,
  phWarningCircle,
} from "../ph-icons";

/** What waits, in one picture; the same on Danas and in "Prijave i pravila". */
export const caseIcons: Record<AdminCaseKind, PhIconData> = {
  accounts: phUserPlus,
  businesses: phStorefront,
  investors: phBriefcase,
  reels: phFilmStrip,
  reviews: phStar,
  moderation: phFlag,
  payments: phWarningCircle,
  banners: phMegaphone,
  question: phChatCircle,
  verification: phSealCheck,
  deletion: phTrash,
  report: phFlag,
};

/** What a reminder asks for, read from its words: a call, a letter, or something else. */
export function reminderIcon(words: string): PhIconData {
  if (/(?:na|po)zv|zov/i.test(words)) return phPhone;
  if (/mail|poslat|pošalj|posalj|pisat|napiš|napis|uput/i.test(words)) return phEnvelopeSimple;
  return phBell;
}
