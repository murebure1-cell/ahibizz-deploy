"use client";

import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { readOverview } from "../../lib/account-overview";
import type { BookingSettings } from "../../lib/booking";
import {
  bookingActorRequest,
  bookingError,
  bookingRequest,
  bookingWrite,
} from "../../lib/booking-client";
import { isTimeZone } from "../../lib/booking-time";
import {
  type BusinessDetailsRequest,
  businessDetailsRequest,
} from "../../lib/business-details-client";
import { hasMapPoint, hasTypedAddress } from "../../lib/business-location";
import {
  type BusinessMediaAsset,
  type BusinessMediaManifest,
  businessMediaUrl,
  inventoryMedia,
} from "../../lib/business-media";
import { businessMediaRequest } from "../../lib/business-media-client";
import {
  type BusinessOwnershipApi,
  businessOwnershipApi,
} from "../../lib/business-ownership-client";
import {
  businessSuspended,
  type DirectoryRequest,
  directoryAccessDenied,
  directoryActorRequest,
  directoryRequest,
  readDirectoryPage,
} from "../../lib/directory-client";
import {
  createDirectoryCreation,
  type DirectoryCreateIntent,
  DirectoryRequestError as RequestError,
} from "../../lib/directory-create-submission";
import {
  type DirectoryListFilter,
  type DirectoryMutation,
  directoryMutationFieldsMatch,
  directoryMutationState,
  effectiveBusiness,
  patchDirectoryBusinessCache,
  uncertainDirectoryMutation,
} from "../../lib/directory-mutation-recovery";
import { msg } from "../../lib/i18n/translate";
import { hasMenuCategory } from "../../lib/menu-categories";
import {
  type BusinessListView,
  businessListViewKey,
  matchesBusinessSearch,
  readBusinessListView,
} from "../../lib/owner-business-list";
import { businessLimitReached, membershipLapsedText, packageFullText } from "../../lib/packages";
import { type PublicBusinessView, publicBusinessImages } from "../../lib/public-business";
import { sponsoredPath } from "../../lib/sponsored";
import { timeoutSignal } from "../../lib/timeout-signal";
import type { DirectoryBusiness } from "../../server/directory/types";
import {
  BusinessCards,
  BusinessHead,
  BusinessListControls,
  BusinessPhotoCard,
  BusinessQuota,
  BusinessRow,
  BusinessRows,
  ListTools,
  StateChip,
} from "../account/OwnerBusinesses";
import ownerList from "../account/owner-businesses.module.css";
import { SubScreen } from "../account/SubScreen";
import screen from "../account/screen.module.css";
import { useOverviewFacts } from "../account/use-overview-facts";
import { ProfileVerification } from "../admin/ProfileVerification";
import { BusinessBookingManager } from "../booking/BusinessBookingManager";
import { LogoHop } from "../brand/LogoHop";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { OwnerWarnings, useOwnWarnings } from "../moderation/OwnerWarnings";
import { RentalFleet } from "../rentals/RentalFleet";
import { StayUnits } from "../stays/StayUnits";
import { BusinessChanges } from "./BusinessChanges";
import { BusinessChecklist } from "./BusinessChecklist";
import { BusinessDeleteAction } from "./BusinessDeleteAction";
import { BusinessDetailsManager } from "./BusinessDetailsManager";
import {
  BusinessEditor,
  type BusinessFields,
  type CategoryOption,
  hasRentalCategory,
  hasStayCategory,
} from "./BusinessEditor";
import { BusinessLogo } from "./BusinessLogo";
import { BusinessMediaManager } from "./BusinessMediaManager";
import { BusinessOwnershipManager } from "./BusinessOwnershipManager";
import hub from "./business-hub.module.css";
import { DirectoryResultCard } from "./DirectoryResultCard";
import styles from "./directory.module.css";
import {
  PublishBar,
  PublishHead,
  PublishIntro,
  PublishPartIntro,
  publishStyles,
  type StepMove,
} from "./PublishSteps";
import { SisterLedSetting } from "./SisterLedSetting";

const statuses = {
  draft: msg("Nacrt"),
  pending: msg("Na pregledu"),
  published: msg("Objavljeno"),
  archived: msg("Arhivirano"),
};
function ReturnedBusinessNote({ business }: { business?: DirectoryBusiness | null }) {
  const t = useT();
  const note = business?.moderationReturn;
  if (business?.status !== "draft" || !note || note.version !== business.version) return null;
  return (
    <div className={styles.returnNote} role="note" aria-label={t("Razlog vraćanja u nacrt")}>
      <strong>{t("Razlog vraćanja u nacrt")}</strong>
      <p>{note.reason}</p>
    </div>
  );
}
/** True when the account's package has no room left. A failed read leaves the answer to the server. */
async function packageFull(accountId: string | undefined): Promise<boolean | "lapsed"> {
  if (!accountId) return false;
  try {
    const response = await fetch("/api/account/overview", {
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
      mode: "same-origin",
      headers: { "X-AhiBizz-Account-ID": accountId },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return false;
    const facts = readOverview(await response.json(), accountId);
    // The free Basic year ended unpaid: nothing can be added until it is paid.
    if (facts.membershipLapsed) return "lapsed";
    return businessLimitReached(facts);
  } catch {
    return false;
  }
}
function errorMessage(error: unknown) {
  const code = error instanceof RequestError ? error.code : "";
  if (code === "MEMBERSHIP_LAPSED") return membershipLapsedText;
  if (code === "BUSINESS_LIMIT_REACHED") return packageFullText;
  if (code === "PACKAGE_PAYMENT_REQUIRED")
    return msg("Nacrt je sačuvan. Za objavu je potrebna aktivna članarina.");
  if (code === "REVIEW_REQUIRED")
    return msg("Prvo pregledaj i odobri ili odbij predložene izmjene.");
  if (code === "MAP_POINT_REQUIRED") return msg("Označi mjesto na mapi.");
  if (code === "BUSINESS_SUSPENDED")
    return msg("Djelatnost je suspendovana nakon treće opomene i ne može se objaviti.");
  if (code === "VERSION_CONFLICT")
    return msg("Djelatnost je u međuvremenu izmijenjena. Otvori je ponovo.");
  if (code === "IDEMPOTENCY_CONFLICT")
    return msg("Ovaj zahtjev je već poslan. Osvježi spisak i provjeri sačuvanu djelatnost.");
  if (code === "AUTHENTICATION_REQUIRED" || code === "ACCOUNT_SUSPENDED")
    return msg("Prijava je istekla. Prijavi se ponovo.");
  if (code === "ACCOUNT_IDENTITY_CHANGED") return msg("Prijavi se ponovo svojim nalogom.");
  if (code === "INVALID_DIRECTORY_INPUT") return msg("Provjeri unesene podatke.");
  return msg("Zahtjev nije uspio. Pokušaj ponovo.");
}
function write(method: string, body: unknown, requestId?: string): RequestInit {
  return {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(requestId ? { "Idempotency-Key": requestId } : {}),
    },
    body: JSON.stringify(body),
  };
}
function staffCount(settings: BookingSettings) {
  const staff = Array.isArray(settings.staff) ? settings.staff : [];
  return { people: staff.length, women: staff.filter((person) => person?.woman === true).length };
}
function readBookingSettings(value: unknown): BookingSettings {
  if (!value || typeof value !== "object") throw new Error("invalid_booking_settings");
  const row = value as BookingSettings;
  if (
    typeof row.enabled !== "boolean" ||
    !isTimeZone(row.timezone) ||
    !Number.isInteger(row.version) ||
    row.version < 0 ||
    row.version > 2147483646 ||
    !Array.isArray(row.windows) ||
    row.windows.length > 28 ||
    !Array.isArray(row.services) ||
    row.services.length > 20
  )
    throw new Error("invalid_booking_settings");
  for (const window of row.windows) {
    if (
      !window ||
      !Number.isInteger(window.weekday) ||
      window.weekday < 1 ||
      window.weekday > 7 ||
      !Number.isInteger(window.startMinute) ||
      !Number.isInteger(window.endMinute) ||
      window.startMinute < 0 ||
      window.endMinute > 1440 ||
      window.startMinute >= window.endMinute
    )
      throw new Error("invalid_booking_window");
  }
  for (const service of row.services) {
    if (
      !service ||
      typeof service.id !== "string" ||
      !service.id ||
      typeof service.name !== "string" ||
      !service.name.trim() ||
      typeof service.active !== "boolean" ||
      !Number.isInteger(service.durationMinutes) ||
      service.durationMinutes < 15 ||
      service.durationMinutes > 240 ||
      service.durationMinutes % 5 !== 0 ||
      !Number.isInteger(service.priceMinor) ||
      service.priceMinor < 0 ||
      service.priceMinor > 10000000
    )
      throw new Error("invalid_booking_service");
  }
  if (new Set(row.services.map((service) => service.id)).size !== row.services.length)
    throw new Error("duplicate_booking_service");
  return row;
}

export function BusinessManager({
  active,
  isOwner,
  initialAll = false,
  initialReview = false,
  startCreation = false,
  embedded = false,
  expectedAccountId,
  request: directoryApi = directoryRequest,
  bookingApi = bookingRequest,
  mediaApi = businessMediaRequest,
  detailsApi = businessDetailsRequest,
  ownershipApi = businessOwnershipApi,
  adminVerification = false,
  mediaImageUrl = businessMediaUrl,
  focusBusinessId = null,
  onlyBusinessId = null,
  onCreationClosed,
}: {
  active: boolean;
  isOwner: boolean;
  initialAll?: boolean;
  initialReview?: boolean;
  startCreation?: boolean;
  embedded?: boolean;
  expectedAccountId?: string;
  request?: DirectoryRequest;
  bookingApi?: typeof bookingRequest;
  mediaApi?: typeof businessMediaRequest;
  detailsApi?: BusinessDetailsRequest;
  ownershipApi?: BusinessOwnershipApi;
  adminVerification?: boolean;
  mediaImageUrl?: (id: string, asset: BusinessMediaAsset, area: "mine" | "public") => string | null;
  /** A business to bring into view once the list holds it ("Otvori" in Odluke). */
  focusBusinessId?: string | null;
  /** The administration's card of one business ("Djelatnosti"): only it, without the list's controls. */
  onlyBusinessId?: string | null;
  /** With startCreation: only the new business's form; called once it closes (saved or not). */
  onCreationClosed?: () => void;
}) {
  const t = useT();
  // The owner's warnings by business (screen 6); the administration's list has none of its own.
  const ownWarnings = useOwnWarnings(active && !isOwner && Boolean(expectedAccountId));
  const ownerWarningsShown = (item: DirectoryBusiness) =>
    !isOwner && item.ownerId === expectedAccountId;
  // The box names the suspension and why; the card's status then stays out (decision 2026-12-01).
  // Until the warnings are read, or if they cannot be, the status stays.
  const suspensionInWarnings = (item: DirectoryBusiness) =>
    businessSuspended(item) &&
    ownerWarningsShown(item) &&
    ownWarnings.get(item.id)?.suspended === true;
  const [items, setItems] = useState<DirectoryBusiness[] | null>(null);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [editing, setEditing] = useState<DirectoryBusiness | null | undefined>(undefined);
  // The named business is brought into view once, when the list first holds it.
  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (!active || !focusBusinessId) {
      focused.current = null;
      return;
    }
    if (focused.current === focusBusinessId) return;
    if (!items?.some((item) => item.id === focusBusinessId)) return;
    const card = document.getElementById(`djelatnost-${focusBusinessId}`);
    if (!card) return;
    focused.current = focusBusinessId;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    card.focus({ preventScroll: true });
  }, [active, focusBusinessId, items]);
  const [detailsBusiness, setDetailsBusiness] = useState<DirectoryBusiness | null>(null);
  // Hours opened from the list go back to the list, not to the business's form.
  const detailsFromList = useRef(false);
  const [stayBusiness, setStayBusiness] = useState<DirectoryBusiness | null>(null);
  const [rentalBusiness, setRentalBusiness] = useState<DirectoryBusiness | null>(null);
  const [ownershipBusiness, setOwnershipBusiness] = useState<DirectoryBusiness | null>(null);
  const [editorDirty, setEditorDirty] = useState(false);
  // Once a new draft is saved, its photographs and the preview follow as steps 4 and 5.
  const [publishing, setPublishing] = useState<{
    business: DirectoryBusiness;
    step: 4 | 5;
    /** The preview opens its part with a screen of its own ("Korak 3") first. */
    intro?: boolean;
    /** The way the flow moved into this step; it slides in from that side. */
    move?: StepMove;
  } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a fresh business version rekeys the base form and discards its dirty marker.
  useEffect(() => setEditorDirty(false), [editing?.id, editing?.version]);
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  // The notice that announced a business just published or sent for review: the logo's symbol
  // hops beside it once (LogoAnimSkok). Any other notice shows no hop.
  const [hopFor, setHopFor] = useState("");
  useEffect(() => {
    if (!notice) setHopFor("");
  }, [notice]);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [searchText, setSearchText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<DirectoryListFilter>(
    initialReview && isOwner ? "review" : "active",
  );
  const reviewOnly = filter === "review";
  const archived = filter === "archived";
  const missingMap = filter === "missingMap";
  const [all, setAll] = useState(initialAll && isOwner);
  // A member's businesses are photo cards; one opens on its own screen (fifth version, prototype
  // "djelatnosti" and "djelatnost"). The administration keeps every business open in its list.
  const member = !isOwner;
  const [openId, setOpenId] = useState<string | null>(null);
  // The member's list as she chose to see it (cards or rows, remembered on the device) and her
  // search over the businesses already loaded.
  const [memberSearch, setMemberSearch] = useState("");
  const [listView, setListView] = useState<BusinessListView>("cards");
  useEffect(() => {
    try {
      setListView(readBusinessListView(window.localStorage.getItem(businessListViewKey)));
    } catch {
      // Storage is closed: the cards, as drawn.
    }
  }, []);
  function chooseListView(view: BusinessListView) {
    setListView(view);
    try {
      window.localStorage.setItem(businessListViewKey, view);
    } catch {
      // The choice then lasts for this visit only.
    }
  }
  const memberFacts = useOverviewFacts(member ? expectedAccountId : undefined, active, refresh);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [bookingBusiness, setBookingBusiness] = useState<Pick<
    DirectoryBusiness,
    "id" | "title"
  > | null>(null);
  const [mediaBusiness, setMediaBusiness] = useState<Pick<
    DirectoryBusiness,
    "id" | "title"
  > | null>(null);
  const [pendingCreate, setPendingCreate] = useState<DirectoryCreateIntent | null>(null);
  const [pendingMutation, setPendingMutation] = useState<DirectoryMutation | null>(null);
  const [returning, setReturning] = useState<DirectoryBusiness | null>(null);
  const [rejectRevision, setRejectRevision] = useState(false);
  const [returnReason, setReturnReason] = useState("");
  const returnReasonId = useId();
  const returnInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (active && returning) returnInput.current?.focus();
  }, [active, returning]);
  const [loginRequired, setLoginRequired] = useState(false);
  const [bookingOption, setBookingOption] = useState<{
    id: string;
    enabled: boolean;
    /** How many people are on the staff list, and how many of them are marked as women. */
    staff: { people: number; women: number };
  } | null>(null);
  const [bookingNote, setBookingNote] = useState("");
  const [bookingLoading, setBookingLoading] = useState(false);
  const reads = useRef(0);
  const bookingReads = useRef(0);
  const writing = useRef<AbortController | null>(null);
  const creation = useRef(createDirectoryCreation());
  const mutation = useRef<DirectoryMutation | null>(null);
  const openedFromLink = useRef(false);
  const checkingRoom = useRef(false);
  const loadedSelection = useRef("");
  const live = useRef(false);
  const epoch = useRef(0);
  const boundary = useRef({ expectedAccountId, directoryApi, bookingApi, mediaApi, isOwner });
  const currentBoundary = useRef(boundary.current);
  currentBoundary.current = { expectedAccountId, directoryApi, bookingApi, mediaApi, isOwner };
  const current = useCallback(
    (access: number) => {
      const value = currentBoundary.current;
      return (
        live.current &&
        epoch.current === access &&
        value.expectedAccountId === expectedAccountId &&
        value.directoryApi === directoryApi &&
        value.bookingApi === bookingApi &&
        value.mediaApi === mediaApi &&
        value.isOwner === isOwner
      );
    },
    [expectedAccountId, directoryApi, bookingApi, mediaApi, isOwner],
  );
  /** Opens an empty form, or says first that the package is full, before anything is filled in. */
  const openNew = useCallback(() => {
    if (creation.current.intent || checkingRoom.current) return;
    setError("");
    setNotice("");
    setBookingNote("");
    if (isOwner) {
      setEditing(null);
      return;
    }
    checkingRoom.current = true;
    const access = epoch.current;
    void packageFull(expectedAccountId).then((full) => {
      checkingRoom.current = false;
      if (!current(access)) return;
      if (full) setError(t(full === "lapsed" ? membershipLapsedText : packageFullText));
      else setEditing(null);
    });
  }, [current, expectedAccountId, isOwner, t]);
  // "Dodaj djelatnost" from the dock, the menu or the map arrives as a link and takes the same check.
  useEffect(() => {
    if (!startCreation) {
      openedFromLink.current = false;
      return;
    }
    if (
      !active ||
      openedFromLink.current ||
      !categories.length ||
      busy ||
      creation.current.intent ||
      checkingRoom.current ||
      editing !== undefined
    )
      return;
    openedFromLink.current = true;
    openNew();
  }, [startCreation, active, categories.length, busy, editing, openNew]);
  const creationOpened = useRef(false);
  useEffect(() => {
    if (!onCreationClosed) return;
    if (editing !== undefined) creationOpened.current = true;
    else if (creationOpened.current && !publishing) onCreationClosed();
  }, [editing, publishing, onCreationClosed]);
  const request = useMemo(
    () => directoryActorRequest(expectedAccountId, directoryApi),
    [expectedAccountId, directoryApi],
  );
  const booking = useMemo(
    () => bookingActorRequest(expectedAccountId, bookingApi),
    [expectedAccountId, bookingApi],
  );
  const clearPrivate = useCallback(
    (preserveCreation = false) => {
      if (preserveCreation) creation.current.retainUncertain();
      epoch.current++;
      reads.current++;
      bookingReads.current++;
      writing.current?.abort();
      writing.current = null;
      loadedSelection.current = "";
      setSearchText("");
      setSearchQuery("");
      setItems(null);
      setCategories([]);
      setHasMore(false);
      setEditing(undefined);
      setDetailsBusiness(null);
      setRentalBusiness(null);
      setStayBusiness(null);
      setOwnershipBusiness(null);
      setReturning(null);
      setReturnReason("");
      // An unknown child command must keep its mounted recovery state, without a private title.
      setBookingBusiness((current) =>
        preserveCreation && current ? { id: current.id, title: "Booking" } : null,
      );
      setMediaBusiness((current) =>
        preserveCreation && current ? { id: current.id, title: t("Fotografije") } : null,
      );
      setBookingOption(null);
      setBookingNote("");
      setBookingLoading(false);
      setNotice("");
      setBusy(false);
      setLoading(false);
      setReadError("");
      if (!preserveCreation) creation.current = createDirectoryCreation();
      setPendingCreate(creation.current.intent);
      if (!preserveCreation) mutation.current = null;
      setPendingMutation(mutation.current);
    },
    [t],
  );
  const denied = useCallback(
    (failure: unknown) => {
      if (!directoryAccessDenied(failure)) return false;
      clearPrivate(true);
      setLoginRequired(true);
      setError(t("Prijavi se ponovo svojim nalogom."));
      return true;
    },
    [clearPrivate, t],
  );
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      epoch.current++;
      reads.current++;
      bookingReads.current++;
      writing.current?.abort();
    };
  }, []);
  useEffect(() => {
    const previous = boundary.current;
    if (
      previous.expectedAccountId !== expectedAccountId ||
      previous.directoryApi !== directoryApi ||
      previous.bookingApi !== bookingApi ||
      previous.mediaApi !== mediaApi ||
      previous.isOwner !== isOwner
    ) {
      boundary.current = { expectedAccountId, directoryApi, bookingApi, mediaApi, isOwner };
      clearPrivate();
      setFilter(initialReview && isOwner ? "review" : "active");
      setAll(initialAll && isOwner);
      setPage(1);
      setError("");
      setLoginRequired(false);
    }
  }, [
    expectedAccountId,
    directoryApi,
    bookingApi,
    mediaApi,
    isOwner,
    initialAll,
    initialReview,
    clearPrivate,
  ]);
  const editingId = editing?.id;
  const commandLocked = busy || pendingCreate !== null || pendingMutation !== null;
  const locked = commandLocked || returning !== null;
  const area = reviewOnly && isOwner ? "review" : all && isOwner ? "admin" : "mine";
  const params = new URLSearchParams({ page: String(page) });
  if (onlyBusinessId && isOwner) params.set("id", onlyBusinessId);
  else if (archived) params.set("status", "archived");
  if (!onlyBusinessId && missingMap && area === "admin") params.set("map", "missing");
  if (!onlyBusinessId && searchQuery) params.set("q", searchQuery);
  const selection = onlyBusinessId && isOwner ? `admin?${params}` : `${area}?${params}`;
  const canContinue = items !== null && loadedSelection.current === selection && hasMore;
  function applySearch(value: string) {
    setSearchText(value);
    setSearchQuery(value.trim());
    setPage(1);
  }
  // A dispatched command keeps its result and lock while another account section is visible.
  // Only a changed actor/transport/role or unmount invalidates that private workspace.
  useEffect(() => {
    const revision = ++bookingReads.current;
    const access = epoch.current;
    setBookingOption(null);
    setBookingLoading(false);
    if (!active || !editingId) return;
    const controller = new AbortController();
    setBookingLoading(true);
    void booking(`mine/businesses/${encodeURIComponent(editingId)}/settings`, {
      signal: controller.signal,
    })
      .then((data) => {
        if (!current(access) || controller.signal.aborted || revision !== bookingReads.current)
          return;
        const settings = readBookingSettings(data.settings);
        setBookingOption({
          id: editingId,
          enabled: settings.enabled,
          staff: staffCount(settings),
        });
      })
      .catch((failure) => {
        if (!current(access)) return;
        if (denied(failure)) return;
        if (current(access) && !controller.signal.aborted && revision === bookingReads.current)
          setBookingNote(t("Booking postavke nisu učitane. Ostaju nepromijenjene."));
      })
      .finally(() => {
        if (!controller.signal.aborted && revision === bookingReads.current)
          setBookingLoading(false);
      });
    return () => controller.abort();
  }, [active, editingId, booking, denied, current, t]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh explicitly invalidates the fetched list after writes and on request.
  useEffect(() => {
    if (
      !active ||
      bookingBusiness ||
      mediaBusiness ||
      detailsBusiness ||
      rentalBusiness ||
      stayBusiness
    )
      return;
    const controller = new AbortController(),
      revision = ++reads.current;
    const access = epoch.current;
    setReadError("");
    const cached = loadedSelection.current === selection && items !== null;
    setLoading(!cached);
    if (!cached) setItems(null);
    // A request that hangs ends as an error that can be retried, not as endless loading.
    // Its own timeout leaves controller.signal unaborted, so the guards below report it.
    const timed = timeoutSignal(controller.signal, 20000);
    const signal = timed.signal;
    const focus = area === "review" && focused.current !== focusBusinessId ? focusBusinessId : null;
    Promise.all([
      readDirectoryPage(request, selection, signal, focus),
      request("categories", { signal }),
    ])
      .then(([list, taxonomy]) => {
        if (!current(access) || controller.signal.aborted || revision !== reads.current) return;
        if (
          !Array.isArray(list.items) ||
          !Array.isArray(taxonomy.categories) ||
          typeof list.hasMore !== "boolean"
        )
          throw new RequestError("UNAVAILABLE");
        setItems(list.items);
        setHasMore(list.hasMore);
        setCategories(taxonomy.categories);
        loadedSelection.current = selection;
        setLoginRequired(false);
        if (missingMap && page > 1 && list.items.length === 0) setPage(page - 1);
      })
      .catch((error) => {
        if (!current(access)) return;
        if (denied(error)) return;
        if (!controller.signal.aborted && revision === reads.current) {
          if (!cached || (error instanceof RequestError && [401, 403].includes(error.status))) {
            setItems(null);
            loadedSelection.current = "";
          }
          setReadError(
            t(
              focus && error instanceof RequestError && error.code === "BUSINESS_NOT_FOUND"
                ? "Djelatnost nije dostupna."
                : errorMessage(error),
            ),
          );
        }
      })
      .finally(() => {
        timed.clear();
        if (current(access) && !controller.signal.aborted && revision === reads.current)
          setLoading(false);
      });
    return () => {
      timed.clear();
      controller.abort();
    };
  }, [
    active,
    refresh,
    selection,
    area,
    focusBusinessId,
    missingMap,
    page,
    bookingBusiness,
    mediaBusiness,
    detailsBusiness,
    rentalBusiness,
    stayBusiness,
    request,
    denied,
    current,
  ]);

  function cacheBusiness(business: DirectoryBusiness) {
    reads.current++;
    setPublishing((current) =>
      current?.business.id === business.id ? { ...current, business } : current,
    );
    setItems((rows) =>
      patchDirectoryBusinessCache(
        rows,
        business,
        filter,
        !searchQuery && page === 1 && ((all && isOwner) || business.ownerId === expectedAccountId),
      ),
    );
  }
  function forgetMutation() {
    mutation.current = null;
    setPendingMutation(null);
  }
  function mutationNotice(intent: DirectoryMutation) {
    if (intent.action === "approve-changes") return t("Izmjene su objavljene.");
    if (intent.action === "reject-changes") return t("Izmjene su odbijene.");
    if (intent.action === "edit" && !isOwner && intent.before.status === "published")
      return t("Podaci su sačuvani.");
    return intent.action === "return-to-draft"
      ? t("Djelatnost je vraćena u nacrt.")
      : intent.action === "archive"
        ? t("Djelatnost je arhivirana.")
        : intent.action === "recover"
          ? t("Djelatnost je vraćena u nacrte.")
          : intent.desiredStatus === "published"
            ? t("Djelatnost je objavljena.")
            : intent.desiredStatus === "pending"
              ? intent.before.status === "draft"
                ? t("Djelatnost je poslana na pregled.")
                : t("Izmjene su poslane na pregled.")
              : t("Nacrt je sačuvan.");
  }
  async function inspectMutation(
    intent: DirectoryMutation,
    controller: AbortController,
    access: number,
  ) {
    try {
      const data = await request(`mine/${encodeURIComponent(intent.before.id)}`, {
        signal: controller.signal,
      });
      if (!current(access) || controller.signal.aborted || mutation.current !== intent) return;
      if (!data.business) throw new RequestError("UNAVAILABLE");
      const state = directoryMutationState(intent, data.business);
      cacheBusiness(data.business);
      setLoginRequired(false);
      if (state === "pending") {
        setError(t("Prethodna izmjena još nije potvrđena. Provjeri ponovo."));
        return;
      }
      forgetMutation();
      const needsPublication =
        state === "matched" &&
        intent.action === "edit" &&
        intent.publish &&
        isOwner &&
        data.business.status !== "published";
      setEditing(
        (state === "changed" || needsPublication) &&
          ["edit", "publish"].includes(intent.action) &&
          data.business.status !== "archived"
          ? data.business
          : undefined,
      );
      setError(
        state === "changed"
          ? t("Djelatnost je u međuvremenu izmijenjena. Provjeri učitano stanje.")
          : needsPublication
            ? t("Podaci su sačuvani. Objava nije potvrđena.")
            : "",
      );
      if (state === "matched" && !needsPublication) setNotice(mutationNotice(intent));
      if (state === "matched" && typeof intent.bookingEnabled === "boolean")
        await updateBookingFlag(
          data.business,
          intent.bookingEnabled,
          intent.wasNew ?? false,
          controller,
          access,
        );
    } catch (failure) {
      if (!current(access) || controller.signal.aborted || mutation.current !== intent) return;
      if (denied(failure)) return;
      setError(t("Prethodna izmjena nije potvrđena. Provjeri ponovo."));
    }
  }
  async function checkPreviousMutation() {
    const intent = mutation.current;
    if (!intent || writing.current || !active) return;
    const controller = new AbortController(),
      access = epoch.current;
    writing.current = controller;
    reads.current++;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await inspectMutation(intent, controller, access);
    } finally {
      if (writing.current === controller) {
        writing.current = null;
        if (current(access) && !controller.signal.aborted) {
          setBusy(false);
          setRefresh((value) => value + 1);
        }
      }
    }
  }

  async function updateBookingFlag(
    business: DirectoryBusiness,
    enabled: boolean,
    wasNew: boolean,
    controller: AbortController,
    access: number,
  ) {
    try {
      if (!current(access) || controller.signal.aborted) return;
      const bookingPath = `mine/businesses/${encodeURIComponent(business.id)}/settings`;
      const fresh = await booking(bookingPath, { signal: controller.signal });
      if (!current(access) || controller.signal.aborted) return;
      const before = readBookingSettings(fresh.settings);
      let confirmed = before;
      if (before.enabled !== enabled) {
        const body = {
          expectedVersion: before.version,
          enabled,
          timezone: before.timezone,
          windows: before.windows.map(({ weekday, startMinute, endMinute }) => ({
            weekday,
            startMinute,
            endMinute,
          })),
          services: before.services.map(({ id, name, durationMinutes, priceMinor, active }) => ({
            id,
            name,
            durationMinutes,
            priceMinor,
            active,
          })),
        };
        const changed = await booking(bookingPath, {
          ...bookingWrite("PATCH", body),
          signal: controller.signal,
        });
        if (!current(access) || controller.signal.aborted) return;
        const after = readBookingSettings(changed.settings);
        const configuration = (value: BookingSettings) =>
          JSON.stringify({
            timezone: value.timezone,
            windows: value.windows
              .map(
                ({ weekday, startMinute, endMinute }) => `${weekday}:${startMinute}:${endMinute}`,
              )
              .sort(),
            services: value.services
              .map(({ id, name, durationMinutes, priceMinor, active }) =>
                JSON.stringify([id, name, durationMinutes, priceMinor, active]),
              )
              .sort(),
          });
        if (
          after.enabled !== enabled ||
          after.version <= before.version ||
          configuration(after) !== configuration(before)
        )
          throw new Error("invalid_booking_ack");
        confirmed = after;
      }
      bookingReads.current++;
      setBookingLoading(false);
      setBookingOption({
        id: business.id,
        enabled: confirmed.enabled,
        staff: staffCount(confirmed),
      });
      setBookingNote("");
      if (wasNew && enabled) setBookingBusiness(business);
    } catch (failure) {
      if (!current(access)) return;
      if (!controller.signal.aborted && denied(failure)) return;
      if (!controller.signal.aborted) {
        bookingReads.current++;
        setBookingLoading(false);
        setBookingOption(null);
        setBookingNote(
          `Podaci djelatnosti su sačuvani. Promjena bookinga nije potvrđena. ${bookingError(failure)} Otvori Booking i provjeri postavke.`,
        );
      }
    }
  }
  async function save(fields: BusinessFields, publish: boolean, replay?: DirectoryCreateIntent) {
    if (
      writing.current ||
      !active ||
      mutation.current ||
      (creation.current.intent && !replay) ||
      (replay && replay !== creation.current.intent)
    )
      return;
    const editingBusiness = replay ? null : editing;
    if (replay) {
      fields = replay.fields;
      publish = replay.publish;
    }
    const controller = new AbortController();
    const access = epoch.current;
    writing.current = controller;
    const call = async (path: string, options: RequestInit = {}) => {
      const result = await request(path, { ...options, signal: controller.signal });
      if (!current(access) || controller.signal.aborted) throw new Error("aborted");
      return result;
    };
    const { bookingEnabled, ...directoryFields } = fields;
    const wasNew = !editingBusiness;
    const updateBooking =
      typeof bookingEnabled === "boolean" &&
      (wasNew
        ? bookingEnabled
        : bookingOption?.id === editingBusiness?.id && bookingOption.enabled !== bookingEnabled);
    setBusy(true);
    setError("");
    setNotice("");
    setBookingNote("");
    setLoginRequired(false);
    reads.current++;
    let committed: DirectoryBusiness | null = null;
    let bookingPermitted = true;
    try {
      const intent = editingBusiness ? null : (replay ?? creation.current.begin(fields, publish));
      if (intent) {
        setPendingCreate(intent);
      }
      if (editingBusiness)
        mutation.current = {
          before: editingBusiness,
          action: "edit",
          useProposedFields: !isOwner && editingBusiness.status === "published",
          fields: directoryFields,
          desiredStatus: editingBusiness.status,
          publish,
          ...(updateBooking ? { bookingEnabled } : {}),
        };
      const data = editingBusiness
        ? await call(
            `mine/${editingBusiness.id}`,
            write("PATCH", { ...directoryFields, expectedVersion: editingBusiness.version }),
          )
        : {
            business: await creation.current.send(intent as DirectoryCreateIntent, (options) =>
              call("mine", options),
            ),
          };
      if (
        !data.business?.id ||
        !Number.isInteger(data.business.version) ||
        data.business.version < 1 ||
        (editingBusiness &&
          (data.business.id !== editingBusiness.id ||
            data.business.version < editingBusiness.version ||
            (data.business.version === editingBusiness.version &&
              !directoryMutationFieldsMatch(
                directoryFields,
                isOwner ? data.business : effectiveBusiness(data.business),
              ))))
      )
        throw new RequestError("UNAVAILABLE");
      let business = data.business as DirectoryBusiness;
      committed = business;
      forgetMutation();
      cacheBusiness(business);
      setEditing(business);
      setPendingCreate(null);
      if (publish && isOwner && business.status !== "published") {
        mutation.current = {
          before: business,
          action: "publish",
          desiredStatus: "published",
          fields: directoryFields,
          wasNew,
          ...(updateBooking ? { bookingEnabled } : {}),
        };
        const published = await call(
          `mine/${business.id}/publish`,
          write("POST", { expectedVersion: business.version }),
        );
        if (
          published.business?.id !== business.id ||
          published.business?.status !== "published" ||
          !Number.isInteger(published.business.version) ||
          published.business.version <= business.version
        )
          throw new RequestError("UNAVAILABLE");
        business = published.business;
        committed = business;
        forgetMutation();
        cacheBusiness(business);
      }
      const unchanged = editingBusiness && business.version === editingBusiness.version;
      const message = business.editorialRevision
        ? t("Izmjene su poslane na pregled.")
        : unchanged
          ? t("Podaci su sačuvani.")
          : business.status === "published"
            ? t("Djelatnost je objavljena.")
            : business.status === "pending"
              ? wasNew || editingBusiness?.status === "draft"
                ? t("Djelatnost je poslana na pregled.")
                : t("Izmjene su poslane na pregled.")
              : t("Nacrt je sačuvan.");
      setNotice(message);
      const arrived =
        !business.editorialRevision &&
        !unchanged &&
        ((business.status === "published" && editingBusiness?.status !== "published") ||
          (business.status === "pending" && (wasNew || editingBusiness?.status === "draft")));
      setHopFor(arrived ? message : "");
      // A new draft goes on to its photographs instead of back to the list.
      if (wasNew && business.status === "draft") setPublishing({ business, step: 4, move: "next" });
      setEditing(undefined);
    } catch (error) {
      if (!current(access) || controller.signal.aborted) return;
      if (mutation.current && !uncertainDirectoryMutation(error)) forgetMutation();
      if (denied(error)) return;
      if (mutation.current) {
        const intent = mutation.current;
        bookingPermitted = false;
        setPendingMutation(intent);
        await inspectMutation(intent, controller, access);
      } else if (committed) {
        bookingPermitted = false;
        try {
          const latest = await call(`mine/${committed.id}`);
          if (
            latest.business?.id !== committed.id ||
            !Number.isInteger(latest.business.version) ||
            latest.business.version < committed.version
          )
            throw new RequestError("UNAVAILABLE");
          cacheBusiness(latest.business);
          bookingPermitted = directoryMutationFieldsMatch(directoryFields, latest.business);
          if (latest.business.status === "published") {
            setNotice(t("Djelatnost je objavljena."));
            setEditing(undefined);
          } else {
            setEditing(latest.business);
            setError(t("Podaci su sačuvani. Objava nije potvrđena."));
          }
        } catch (failure) {
          if (!current(access) || controller.signal.aborted) return;
          if (denied(failure)) return;
          setEditing(undefined);
          setError(t("Podaci su sačuvani. Osvježi spisak radi provjere objave."));
        }
      } else {
        setPendingCreate(creation.current.intent);
        setLoginRequired(error instanceof RequestError && error.status === 401);
        setError(
          creation.current.intent
            ? t("Ishod unosa nije potvrđen. Ponovi isti unos da provjerimo sačuvanu djelatnost.")
            : t(errorMessage(error)),
        );
      }
    } finally {
      if (
        committed &&
        bookingPermitted &&
        updateBooking &&
        typeof bookingEnabled === "boolean" &&
        current(access) &&
        !controller.signal.aborted
      )
        await updateBookingFlag(committed, bookingEnabled, wasNew, controller, access);
      if (writing.current === controller) {
        writing.current = null;
        if (current(access) && !controller.signal.aborted) {
          setBusy(false);
          setRefresh((value) => value + 1);
        }
      }
    }
  }
  async function move(
    item: DirectoryBusiness,
    action: Exclude<DirectoryMutation["action"], "edit">,
    reason?: string,
  ) {
    if (writing.current || !active || creation.current.intent || mutation.current) return;
    const returningToDraft = action === "return-to-draft";
    const rejecting = action === "reject-changes";
    const reviewing = returningToDraft || rejecting || action === "approve-changes";
    const trimmedReason = reason?.trim() ?? "";
    // A member's "Pošalji na pregled" may go without a point when the address is typed (the
    // administration sets the point before publishing); publishing itself needs the point.
    if (action === "publish" && !hasMapPoint(item) && (isOwner || !hasTypedAddress(item))) {
      setError(
        isOwner ? t("Označi mjesto na mapi.") : t("Označi mjesto na mapi ili upiši adresu."),
      );
      return;
    }
    if (
      (returningToDraft || rejecting) &&
      (!isOwner ||
        !["pending", "published"].includes(item.status) ||
        trimmedReason.length < 2 ||
        trimmedReason.length > 500)
    ) {
      setError(t("Upiši razlog od 2 do 500 znakova."));
      return;
    }
    const controller = new AbortController();
    const access = epoch.current;
    writing.current = controller;
    setBusy(true);
    setError("");
    setNotice("");
    reads.current++;
    const intent: DirectoryMutation = {
      before: item,
      action,
      ...(returningToDraft || rejecting ? { reason: trimmedReason } : {}),
      desiredStatus:
        action === "archive"
          ? "archived"
          : action === "recover" || returningToDraft
            ? "draft"
            : isOwner
              ? "published"
              : "pending",
    };
    mutation.current = intent;
    try {
      const data = await request(reviewing ? `review/${item.id}` : `mine/${item.id}/${action}`, {
        ...write(
          reviewing ? "PATCH" : "POST",
          reviewing
            ? {
                status: returningToDraft ? "draft" : action,
                expectedVersion: item.version,
                ...(trimmedReason ? { reason: trimmedReason } : {}),
              }
            : { expectedVersion: item.version },
        ),
        signal: controller.signal,
      });
      if (!current(access) || controller.signal.aborted) return;
      if (
        data.business?.id !== item.id ||
        !Number.isInteger(data.business.version) ||
        data.business.version < item.version ||
        data.business.status !== intent.desiredStatus ||
        (reviewing && directoryMutationState(intent, data.business) !== "matched")
      )
        throw new RequestError("UNAVAILABLE");
      cacheBusiness(data.business);
      forgetMutation();
      setReturning(null);
      setReturnReason("");
      setNotice(mutationNotice(intent));
      // Sent for review or published: the publishing steps are done.
      setPublishing((current) => (current?.business.id === item.id ? null : current));
    } catch (error) {
      if (!current(access) || controller.signal.aborted) return;
      if (!uncertainDirectoryMutation(error)) forgetMutation();
      if (denied(error)) return;
      if (mutation.current) {
        setReturning(null);
        setReturnReason("");
        setPendingMutation(intent);
        await inspectMutation(intent, controller, access);
      } else {
        if (reviewing && error instanceof RequestError && error.status === 409) {
          setReturning(null);
          try {
            const latest = await request(`mine/${item.id}`, { signal: controller.signal });
            if (!current(access) || controller.signal.aborted) return;
            if (
              !latest.business ||
              latest.business.id !== item.id ||
              !Number.isInteger(latest.business.version) ||
              latest.business.version < item.version
            )
              throw new RequestError("UNAVAILABLE");
            cacheBusiness(latest.business);
          } catch (failure) {
            if (!current(access) || controller.signal.aborted) return;
            if (denied(failure)) return;
          }
        }
        setError(t(errorMessage(error)));
      }
    } finally {
      if (writing.current === controller) {
        writing.current = null;
        if (current(access) && !controller.signal.aborted) {
          setBusy(false);
          setRefresh((value) => value + 1);
        }
      }
    }
  }
  function mediaChanged(manifest: BusinessMediaManifest) {
    const approved = inventoryMedia(manifest);
    const patch = {
      version: manifest.businessVersion,
      status: manifest.status,
      pendingMedia: !!manifest.pendingMedia,
      ...(approved ? { media: approved } : {}),
    };
    setItems(
      (current) =>
        current?.map((row) => (row.id === manifest.businessId ? { ...row, ...patch } : row)) ??
        current,
    );
    setStayBusiness((current) =>
      current?.id === manifest.businessId ? { ...current, ...patch } : current,
    );
    setMediaBusiness((current) =>
      current?.id === manifest.businessId ? { ...current, ...patch } : current,
    );
    setEditing((current) =>
      current?.id === manifest.businessId ? { ...current, ...patch } : current,
    );
    setPublishing((current) =>
      current?.business.id === manifest.businessId
        ? { ...current, business: { ...current.business, ...patch } }
        : current,
    );
  }
  if (stayBusiness && expectedAccountId)
    return (
      <div className={styles.workspace}>
        <button type="button" className={styles.secondary} onClick={() => setStayBusiness(null)}>
          {t("Nazad na djelatnosti")}
        </button>
        <h2>{stayBusiness.title}</h2>
        {active && (
          <StayUnits
            key={`${expectedAccountId}:${stayBusiness.id}`}
            businessId={stayBusiness.id}
            actor={expectedAccountId}
            businessTitle={stayBusiness.title}
            photos={stayBusiness.media?.gallery}
            mediaOnReview={stayBusiness.pendingMedia}
            onMediaChanged={mediaChanged}
          />
        )}
      </div>
    );
  if (rentalBusiness && expectedAccountId)
    return (
      <div className={styles.workspace}>
        <button type="button" className={styles.secondary} onClick={() => setRentalBusiness(null)}>
          {t("Nazad na djelatnosti")}
        </button>
        <h2>{rentalBusiness.title}</h2>
        {active && (
          <RentalFleet
            key={`${expectedAccountId}:${rentalBusiness.id}`}
            businessId={rentalBusiness.id}
            actor={expectedAccountId}
            photos={rentalBusiness.media?.gallery}
            mediaOnReview={rentalBusiness.pendingMedia}
            onPhotos={() => {
              setMediaBusiness(rentalBusiness);
              setRentalBusiness(null);
            }}
          />
        )}
      </div>
    );
  if (ownershipBusiness && isOwner)
    return (
      <BusinessOwnershipManager
        key={`${ownershipBusiness.id}:${expectedAccountId ?? ""}`}
        businessId={ownershipBusiness.id}
        active={active}
        expectedAccountId={expectedAccountId}
        api={ownershipApi}
        onAccessDenied={denied}
        onChanged={(row) => {
          cacheBusiness(row);
          setEditing(row);
        }}
        onBack={() => {
          setOwnershipBusiness(null);
          setRefresh((value) => value + 1);
        }}
      />
    );
  if (detailsBusiness) {
    const leaveDetails = () => {
      setDetailsBusiness(null);
      if (detailsFromList.current) setEditing(undefined);
      detailsFromList.current = false;
      setRefresh((value) => value + 1);
    };
    const details = (
      <BusinessDetailsManager
        key={`${detailsBusiness.id}:${expectedAccountId ?? ""}`}
        businessId={detailsBusiness.id}
        businessTitle={detailsBusiness.title}
        administrator={isOwner}
        active={active}
        expectedAccountId={expectedAccountId}
        request={detailsApi}
        onAccessDenied={denied}
        onChanged={(row) => {
          cacheBusiness(row);
          setEditing(row);
          setDetailsBusiness(row);
        }}
        onBack={leaveDetails}
        bare={member}
      />
    );
    // A member's hours open as a screen under the business (fifth version, prototype "radno").
    return member ? (
      <div className={screen.screen}>
        <SubScreen title={t("Radno vrijeme")} onBack={leaveDetails}>
          {details}
        </SubScreen>
      </div>
    ) : (
      details
    );
  }
  if (publishing) {
    const draft = publishing.business;
    const leave = () => {
      setPublishing(null);
      setRefresh((value) => value + 1);
    };
    const categoryName = (id: string | null) =>
      categories.find((item) => item.id === id)?.name ?? null;
    const card: PublicBusinessView = {
      id: draft.id,
      title: draft.title,
      categoryName: categoryName(draft.categoryId),
      subcategoryName: categoryName(draft.subcategoryId),
      description: draft.description,
      contactEmail: draft.contactEmail,
      contactPhone: draft.contactPhone,
      websiteUrl: draft.websiteUrl,
      addressLine: draft.addressLine,
      city: draft.city,
      countryCode: draft.countryCode,
      latitude: draft.latitude,
      longitude: draft.longitude,
      verified: false,
      ...(draft.sisterLed === true ? { sisterLed: true } : {}),
      ...publicBusinessImages(draft.id, draft.media, (id, asset) =>
        mediaImageUrl(id, asset, "mine"),
      ),
    };
    const pictured = Boolean(card.image || card.logo);
    return (
      <div className={publishStyles.flow} data-publish-flow="" data-hides-tab-bar="">
        <PublishHead step={publishing.step} onClose={leave} reviewed={!isOwner} />
        {publishing.step === 4 ? (
          <div key="photos" className={publishStyles.step} data-step-in={publishing.move}>
            <PublishIntro
              title={t("Dodaj slike")}
              text={t("Logo, naslovna i fotografije galerije.")}
            />
            <BusinessMediaManager
              key={draft.id}
              businessId={draft.id}
              businessTitle={draft.title}
              active={active}
              expectedAccountId={expectedAccountId}
              request={mediaApi}
              imageUrl={mediaImageUrl}
              onAccessDenied={denied}
              onChanged={mediaChanged}
            />
            <PublishBar step={4}>
              <button
                type="button"
                data-kind="back"
                onClick={() => {
                  setPublishing(null);
                  setEditing(draft);
                }}
              >
                {t("Nazad")}
              </button>
              <button
                type="button"
                onClick={() =>
                  setPublishing({ business: draft, step: 5, intro: true, move: "next" })
                }
              >
                {t("Dalje")}
              </button>
            </PublishBar>
          </div>
        ) : publishing.intro ? (
          <div key="preview-intro" className={publishStyles.step} data-step-in={publishing.move}>
            <PublishPartIntro
              part={3}
              title={t("Još samo pregled")}
              text={
                isOwner
                  ? t("Pogledaj kako te ljudi vide u pretrazi, pa objavi djelatnost.")
                  : t("Pogledaj kako te ljudi vide u pretrazi, pa je pošalji administratoru.")
              }
              photo="/foto/v4-boravak-sofa.webp"
            />
            <PublishBar step={5} intro>
              <button
                type="button"
                data-kind="back"
                onClick={() => setPublishing({ business: draft, step: 4, move: "back" })}
              >
                {t("Nazad")}
              </button>
              <button
                type="button"
                onClick={() => setPublishing({ business: draft, step: 5, move: "next" })}
              >
                {t("Dalje")}
              </button>
            </PublishBar>
          </div>
        ) : (
          <div key="preview" className={publishStyles.step} data-step-in={publishing.move}>
            <PublishIntro
              title={t("Ovako će izgledati")}
              text={
                isOwner
                  ? t("Objava postaje vidljiva čim je objaviš.")
                  : t("Administrator pregleda objavu prije nego što postane vidljiva.")
              }
            />
            <div className={publishStyles.preview}>
              <DirectoryResultCard preview business={card} />
              <p className={publishStyles.ready} data-missing={pictured ? undefined : ""}>
                <Icon name={pictured ? "check" : "info"} />
                {pictured
                  ? t("Podaci i slike su uneseni.")
                  : t("Još nema slike. Kartica s fotografijom privlači više pogleda.")}
              </p>
              {error && (
                <p className={styles.error} role="alert">
                  {error}
                </p>
              )}
            </div>
            <PublishBar step={5}>
              <button
                type="button"
                data-kind="back"
                onClick={() =>
                  setPublishing({ business: draft, step: 5, intro: true, move: "back" })
                }
              >
                {t("Nazad")}
              </button>
              <button
                type="button"
                data-kind="main"
                disabled={locked}
                onClick={() => void move(draft, "publish")}
              >
                {busy ? t("Spremanje…") : isOwner ? t("Objavi") : t("Pošalji na pregled")}
              </button>
            </PublishBar>
          </div>
        )}
      </div>
    );
  }
  if (mediaBusiness) {
    const leaveMedia = () => {
      setMediaBusiness(null);
      setRefresh((value) => value + 1);
    };
    const media = (
      <BusinessMediaManager
        key={mediaBusiness.id}
        businessId={mediaBusiness.id}
        businessTitle={mediaBusiness.title}
        active={active}
        expectedAccountId={expectedAccountId}
        request={mediaApi}
        imageUrl={mediaImageUrl}
        onAccessDenied={denied}
        onChanged={mediaChanged}
        onBack={leaveMedia}
        bare={member}
      />
    );
    // A member's photos open as a screen under the business (prototype "slike").
    return member ? (
      <div className={screen.screen}>
        <SubScreen title={t("Slike")} intro={<bdi>{mediaBusiness.title}</bdi>} onBack={leaveMedia}>
          {media}
        </SubScreen>
      </div>
    ) : (
      media
    );
  }
  if (bookingBusiness) {
    return (
      <div className={member ? screen.screen : styles.workspace}>
        {notice && (
          <p className={styles.notice} role="status">
            {notice === hopFor && <LogoHop />}
            {notice}
          </p>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <BusinessBookingManager
          active={active}
          expectedAccountId={expectedAccountId}
          request={bookingApi}
          onAccessDenied={denied}
          businessId={bookingBusiness.id}
          businessTitle={bookingBusiness.title}
          onBack={() => {
            setBookingBusiness(null);
            setRefresh((value) => value + 1);
          }}
        />
      </div>
    );
  }
  const opened =
    member && openId && editing === undefined
      ? (items?.find((item) => item.id === openId) ?? null)
      : null;
  const stateLabel = (item: DirectoryBusiness) =>
    businessSuspended(item) ? t("Suspendovana") : t(statuses[item.status]);
  const categoryOf = (item: DirectoryBusiness) =>
    categories.find((category) => category.id === item.categoryId);
  const photosOf = (item: DirectoryBusiness) =>
    [item.media?.cover, ...(item.media?.gallery ?? [])]
      .map((asset) => (asset ? mediaImageUrl(item.id, asset, "mine") : null))
      .filter((url): url is string => Boolean(url));
  const found = (items ?? []).filter((item) =>
    matchesBusinessSearch(memberSearch, [item.title, item.city, t(categoryOf(item)?.name ?? "")]),
  );
  const MemberList = listView === "list" ? BusinessRows : BusinessCards;
  const MemberItem = listView === "list" ? BusinessRow : BusinessPhotoCard;
  const openBusiness = (id: string) => {
    setOpenId(id);
    setError("");
    setNotice("");
    setBookingNote("");
    window.scrollTo({ top: 0 });
  };
  // Who runs the business sits beside the basic data: above the form for the administration,
  // under it on a member's screen, where the form comes first as drawn.
  const sisterSetting = editing && editing.status !== "archived" && expectedAccountId && (
    <SisterLedSetting
      key={editing.id}
      business={editing}
      summary={[
        t(categories.find((item) => item.id === editing.categoryId)?.name ?? ""),
        editing.city?.trim(),
      ]
        .filter(Boolean)
        .join(" · ")}
      own={editing.ownerId === expectedAccountId}
      disabled={!active || locked}
      staff={
        bookingOption?.id === editing.id && bookingOption.enabled ? bookingOption.staff : undefined
      }
      staffDisabled={locked || editorDirty}
      onStaff={() => setBookingBusiness(editing)}
      request={request}
      onAccessDenied={denied}
      onChanged={(row) => {
        // The version stays, so the form below keeps what is typed in it.
        cacheBusiness(row);
        setEditing((open) => (open?.id === row.id ? row : open));
      }}
    />
  );
  const cancelEditing = () => {
    if (creation.current.intent || mutation.current) return;
    setEditing(undefined);
    setError("");
    setBookingNote("");
  };
  // A member edits a business's basic data on a screen under it (prototype "osnovno").
  const editFrame = (content: ReactNode) =>
    member && editing ? (
      <SubScreen
        title={t("Osnovni podaci")}
        intro={<bdi>{editing.title}</bdi>}
        onBack={cancelEditing}
        backDisabled={locked}
      >
        {content}
      </SubScreen>
    ) : (
      content
    );
  const closeBusiness = () => {
    const id = openId;
    setOpenId(null);
    requestAnimationFrame(() => {
      const card = id ? document.getElementById(`djelatnost-${id}`) : null;
      card?.scrollIntoView({ block: "center" });
      card?.focus({ preventScroll: true });
    });
  };
  return (
    <div
      className={member ? `${styles.workspace} ${screen.screen}` : styles.workspace}
      aria-busy={busy || loading}
    >
      {member && editing === undefined ? (
        !opened && (
          <>
            <header className={screen.rootHead} data-root-screen="businesses">
              <h1 className={screen.big} tabIndex={-1}>
                {t("Moje djelatnosti")}
              </h1>
              <button
                type="button"
                className={screen.round}
                aria-label={t("Dodaj djelatnost")}
                disabled={locked || loading || categories.length === 0}
                onClick={openNew}
              >
                <Icon name="plus" />
              </button>
            </header>
            <BusinessQuota facts={memberFacts} />
            {items && (items.length > 1 || memberSearch) && (
              <BusinessListControls
                query={memberSearch}
                view={listView}
                onQuery={setMemberSearch}
                onView={chooseListView}
              />
            )}
          </>
        )
      ) : member ? null : (
        <div className={styles.header}>
          {!embedded && (
            <div>
              <h1>{all && isOwner ? t("Sve djelatnosti") : t("Moje djelatnosti")}</h1>
            </div>
          )}
          {editing === undefined && !onlyBusinessId && !onCreationClosed && (
            <button
              type="button"
              className={styles.primary}
              disabled={locked || loading || categories.length === 0}
              onClick={openNew}
            >
              <Icon name="shop" />
              {t("Dodaj djelatnost")}
            </button>
          )}
        </div>
      )}
      {(error || readError) && (
        <p role="alert" className={styles.error}>
          {error || readError}
        </p>
      )}
      {loginRequired && !busy && (
        <div className={styles.notice}>
          <Link
            className={styles.secondary}
            href="/prijava?nastavi=%2Fnalog%3Fodjeljak%3Ddjelatnosti"
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("Obnovi prijavu u novoj kartici")}
          >
            {t("Obnovi prijavu")}
          </Link>
        </div>
      )}
      {pendingCreate && !busy && (
        <div className={styles.notice} role="status">
          <p>{t("Prethodni unos još nije potvrđen.")}</p>
          <button
            type="button"
            className={styles.primary}
            disabled={!active}
            onClick={() => void save(pendingCreate.fields, pendingCreate.publish, pendingCreate)}
          >
            {t("Ponovi isti unos")}
          </button>
        </div>
      )}
      {pendingMutation && !busy && (
        <div className={styles.notice} role="status">
          <p>{t("Prethodna izmjena još nije potvrđena.")}</p>
          <button
            type="button"
            className={styles.primary}
            disabled={!active}
            onClick={() => void checkPreviousMutation()}
          >
            {t("Provjeri prethodnu izmjenu")}
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className={styles.notice}>
          {notice === hopFor && <LogoHop />}
          {notice}
        </p>
      )}
      {bookingNote && (
        <p role="alert" className={styles.notice}>
          {bookingNote}
        </p>
      )}
      {bookingLoading && <p role="status">{t("Dohvaćanje booking postavki…")}</p>}
      {editing !== undefined ? (
        editFrame(
          <>
            <ReturnedBusinessNote business={editing} />
            {/* Members reach hours, units and vehicles from the business hub; the old row of
              buttons above the form stays only for the administration. */}
            {editing && isOwner && (
              <div className={styles.businessActions}>
                {(editing.hasStayUnits ||
                  hasStayCategory(categories, editing.categoryId, editing.subcategoryId)) && (
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={locked || editorDirty}
                    onClick={() => setStayBusiness(editing)}
                  >
                    <Icon name="bed" /> Smještaj
                  </button>
                )}
                {bookingOption?.id === editing.id &&
                  bookingOption.enabled &&
                  hasStayCategory(categories, editing.categoryId, editing.subcategoryId) && (
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={locked || editorDirty}
                      onClick={() => setBookingBusiness(editing)}
                    >
                      <Icon name="calendar" /> Termini usluga
                    </button>
                  )}
                {(editing.hasRentalVehicles ||
                  hasRentalCategory(categories, editing.categoryId, editing.subcategoryId)) && (
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={locked || editorDirty}
                    onClick={() => setRentalBusiness(editing)}
                  >
                    <Icon name="car" /> Automobili
                  </button>
                )}
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={locked || editorDirty}
                  title={editorDirty ? t("Prvo sačuvaj izmjene djelatnosti") : undefined}
                  onClick={() => setDetailsBusiness(editing)}
                >
                  <Icon name="clock" />
                  {t("Radno vrijeme i sadržaji")}
                </button>
                {isOwner && (
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={locked || editorDirty}
                    title={editorDirty ? t("Prvo sačuvaj izmjene djelatnosti") : undefined}
                    onClick={() => setOwnershipBusiness(editing)}
                  >
                    <Icon name="user" />
                    {t("Dodijeli vlasnika")}
                  </button>
                )}
                {isOwner && adminVerification && active && expectedAccountId && (
                  <ProfileVerification
                    kind="business"
                    id={editing.id}
                    actorId={expectedAccountId}
                    disabled={locked || editorDirty}
                    canGrant={editing.status !== "archived"}
                    onAccessDenied={denied}
                  />
                )}
              </div>
            )}
            {!member && sisterSetting}
            <BusinessEditor
              key={editing ? `${editing.id}:${editing.version}` : "new"}
              initial={editing ? (isOwner ? editing : effectiveBusiness(editing)) : undefined}
              categories={categories}
              busy={locked}
              canPublish={isOwner}
              currentStatus={editing?.status}
              bookingEnabled={
                editing
                  ? bookingOption?.id === editing.id
                    ? bookingOption.enabled
                    : undefined
                  : false
              }
              onSave={save}
              onDirty={() => setEditorDirty(true)}
              onCancel={cancelEditing}
              bare={member && editing !== null}
            />
            {member && sisterSetting}
          </>,
        )
      ) : onCreationClosed ? null : (
        <>
          {returning && (
            <form
              className={styles.returnForm}
              aria-label={
                rejectRevision ? t("Odbijanje izmjena") : t("Vraćanje djelatnosti u nacrt")
              }
              onSubmit={(event) => {
                event.preventDefault();
                void move(
                  returning,
                  rejectRevision ? "reject-changes" : "return-to-draft",
                  returnReason,
                );
              }}
            >
              <fieldset disabled={commandLocked}>
                <h2>{rejectRevision ? t("Odbij izmjene") : t("Vrati u nacrt")}</h2>
                <p>{returning.title}</p>
                <label htmlFor={returnReasonId}>
                  {rejectRevision ? t("Razlog odbijanja") : t("Razlog vraćanja")}
                  <input
                    id={returnReasonId}
                    ref={returnInput}
                    value={returnReason}
                    onChange={(event) => setReturnReason(event.target.value)}
                    minLength={2}
                    maxLength={500}
                    required
                    autoComplete="off"
                  />
                </label>
                <div className={styles.returnActions}>
                  <button type="submit" className={styles.primary}>
                    {busy
                      ? t("Spremanje…")
                      : rejectRevision
                        ? t("Odbij izmjene")
                        : t("Vrati u nacrt")}
                  </button>
                  <button
                    type="button"
                    className={styles.cancel}
                    onClick={() => {
                      setReturning(null);
                      setReturnReason("");
                      setError("");
                    }}
                  >
                    {rejectRevision ? t("Odustani") : t("Odustani od vraćanja")}
                  </button>
                </div>
              </fieldset>
            </form>
          )}
          {!member && (
            <div
              className={styles.listControls}
              style={onlyBusinessId ? { display: "none" } : undefined}
            >
              {isOwner && (
                <search aria-label={t("Pretraga djelatnosti")}>
                  <form
                    className={styles.manageSearch}
                    onSubmit={(event) => {
                      event.preventDefault();
                      applySearch(searchText);
                    }}
                  >
                    <input
                      type="search"
                      name="q"
                      aria-label={t("Naziv ili grad")}
                      placeholder={t("Naziv ili grad")}
                      maxLength={120}
                      disabled={locked}
                      value={searchText}
                      onChange={(event) => {
                        const next = event.target.value;
                        setSearchText(next);
                        if (!next && searchQuery) applySearch("");
                      }}
                    />
                    <button type="submit" className={styles.secondary} disabled={locked}>
                      {t("Pretraži")}
                    </button>
                    {(searchQuery || searchText) && (
                      <button
                        type="button"
                        className={styles.cancel}
                        disabled={locked}
                        onClick={() => applySearch("")}
                      >
                        {t("Očisti pretragu")}
                      </button>
                    )}
                  </form>
                </search>
              )}
              <div className={styles.toolbar}>
                <div className={styles.filters}>
                  {isOwner && (
                    <label>
                      <input
                        type="checkbox"
                        checked={all}
                        disabled={locked || loading}
                        onChange={(event) => {
                          if (!archived) setFilter("active");
                          setAll(event.target.checked);
                          setPage(1);
                        }}
                      />
                      {t("Sve djelatnosti")}
                    </label>
                  )}
                  {isOwner && (
                    <label>
                      <input
                        type="checkbox"
                        checked={reviewOnly}
                        disabled={locked || loading}
                        onChange={(event) => {
                          setFilter(event.target.checked ? "review" : "active");
                          if (event.target.checked) setAll(true);
                          setPage(1);
                        }}
                      />
                      {t("Na pregledu")}
                    </label>
                  )}
                  {isOwner && embedded && (
                    <label>
                      <input
                        type="checkbox"
                        checked={missingMap}
                        disabled={locked || loading}
                        onChange={(event) => {
                          setFilter(event.target.checked ? "missingMap" : "active");
                          if (event.target.checked) setAll(true);
                          setPage(1);
                        }}
                      />
                      {t("Bez lokacije na mapi")}
                    </label>
                  )}
                  <label>
                    <input
                      type="checkbox"
                      checked={archived}
                      disabled={locked || loading}
                      onChange={(event) => {
                        setFilter(event.target.checked ? "archived" : "active");
                        setPage(1);
                      }}
                    />
                    {t("Arhivirane")}
                  </label>
                </div>
                <button
                  type="button"
                  className={styles.cancel}
                  disabled={locked || loading}
                  onClick={() => {
                    setError("");
                    setRefresh((value) => value + 1);
                  }}
                >
                  {t("Osvježi")}
                </button>
              </div>
            </div>
          )}
          {!items && !error && !readError && <p role="status">{t("Dohvaćanje djelatnosti…")}</p>}
          {!items && readError && !loading && (
            <button
              type="button"
              className={styles.secondary}
              onClick={() => {
                setError("");
                setReadError("");
                setRefresh((value) => value + 1);
              }}
            >
              {t("Pokušaj ponovo")}
            </button>
          )}
          {categories.length === 0 && items && isOwner && (
            <p className={styles.notice}>{t("Prvo dodaj kategoriju u administraciji.")}</p>
          )}
          {items?.length === 0 && onlyBusinessId && (
            <p role="status">{t("Ove djelatnosti više nema.")}</p>
          )}
          {items?.length === 0 && !onlyBusinessId && (
            <div className={styles.empty}>
              <Icon name="shop" />
              <h2>
                {searchQuery
                  ? t("Nema rezultata za ovu pretragu.")
                  : reviewOnly
                    ? t("Nema djelatnosti na pregledu.")
                    : missingMap
                      ? t("Sve objavljene djelatnosti imaju lokaciju na mapi.")
                      : archived
                        ? t("Nema arhiviranih djelatnosti.")
                        : t("Još nemaš djelatnost")}
              </h2>
              {!searchQuery && !reviewOnly && !missingMap && (
                <p>
                  {archived
                    ? t("Ovdje ćeš pronaći arhivirane profile.")
                    : t("Još nemaš djelatnost. Dodaj je da te ljudi pronađu u pretrazi.")}
                </p>
              )}
              {/* As drawn (board Nema djelatnosti): the way to the first one, inside the block. */}
              {!searchQuery && !reviewOnly && !missingMap && !archived && (
                <Link
                  className={member ? "button button-ink" : "button button-primary"}
                  href="/nalog?odjeljak=djelatnosti&novo=1"
                  prefetch={false}
                >
                  {member ? t("Dodaj djelatnost") : t("Objavi djelatnost")}
                </Link>
              )}
            </div>
          )}
          {member && !opened ? (
            <>
              {items && items.length > 0 && found.length === 0 && (
                <p role="status" className={ownerList.noMatch}>
                  {t("Nema rezultata za ovu pretragu.")}
                  <button
                    type="button"
                    className={screen.textButton}
                    onClick={() => setMemberSearch("")}
                  >
                    {t("Očisti pretragu")}
                  </button>
                </p>
              )}
              <MemberList>
                {found.map((item) => (
                  <MemberItem
                    key={item.id}
                    id={`djelatnost-${item.id}`}
                    title={item.title}
                    photo={photosOf(item)[0] ?? null}
                    monogram={item.title.slice(0, 1).toLocaleUpperCase("bs")}
                    state={{
                      label: stateLabel(item),
                      status: businessSuspended(item) ? "suspended" : item.status,
                    }}
                    category={t(categoryOf(item)?.name ?? "")}
                    categorySlug={categoryOf(item)?.slug}
                    city={item.city}
                    disabled={locked}
                    onOpen={() => openBusiness(item.id)}
                  />
                ))}
              </MemberList>
            </>
          ) : (
            <div className={styles.list}>
              {(opened ? [opened] : items)?.map((item) => {
                const stays =
                  item.hasStayUnits ||
                  hasStayCategory(categories, item.categoryId, item.subcategoryId);
                const cars =
                  item.hasRentalVehicles ||
                  hasRentalCategory(categories, item.categoryId, item.subcategoryId);
                return (
                  <article
                    key={item.id}
                    id={`djelatnost-${item.id}`}
                    className={hub.hub}
                    data-design="business-hub"
                    data-screen={opened ? "one" : undefined}
                    data-hides-tab-bar={opened ? "" : undefined}
                    data-focused={item.id === focusBusinessId || undefined}
                    tabIndex={item.id === focusBusinessId ? -1 : undefined}
                    aria-label={item.id === focusBusinessId ? item.title : undefined}
                  >
                    {opened ? (
                      <BusinessHead
                        title={item.title}
                        photos={photosOf(item)}
                        monogram={item.title.slice(0, 1).toLocaleUpperCase("bs")}
                        state={
                          suspensionInWarnings(item) ? null : (
                            <StateChip
                              state={{
                                label: stateLabel(item),
                                status: businessSuspended(item) ? "suspended" : item.status,
                              }}
                            />
                          )
                        }
                        category={t(categoryOf(item)?.name ?? "")}
                        city={item.city}
                        onBack={closeBusiness}
                        publicHref={
                          item.status === "published" ? `/djelatnosti/${item.id}` : undefined
                        }
                      />
                    ) : (
                      <div className={hub.top}>
                        <span className={hub.logo} aria-hidden="true">
                          {item.media?.logo && mediaImageUrl(item.id, item.media.logo, "mine") ? (
                            <BusinessLogo
                              src={mediaImageUrl(item.id, item.media.logo, "mine") as string}
                              alt=""
                              monogram={item.title.slice(0, 1).toLocaleUpperCase("bs")}
                              sizes="52px"
                            />
                          ) : (
                            item.title.slice(0, 1).toLocaleUpperCase("bs")
                          )}
                        </span>
                        <div className={hub.who}>
                          <h2 dir="auto">{item.title}</h2>
                          {item.city && <p dir="auto">{item.city}</p>}
                          {item.status === "published" && (
                            <Link className={hub.profile} href={`/djelatnosti/${item.id}`}>
                              {t("Javni profil")}
                              <Icon name="external" aria-hidden="true" />
                            </Link>
                          )}
                        </div>
                        {!suspensionInWarnings(item) && (
                          <span
                            className={hub.state}
                            data-status={businessSuspended(item) ? "suspended" : item.status}
                          >
                            {stateLabel(item)}
                          </span>
                        )}
                      </div>
                    )}
                    {ownerWarningsShown(item) && (
                      <OwnerWarnings warnings={ownWarnings.get(item.id)} />
                    )}
                    {/* The administration's card already names what is missing, in its own words. */}
                    {!onlyBusinessId && (
                      <BusinessChecklist business={item} categories={categories} />
                    )}
                    {(item.moderationReturn ||
                      item.revisionRejection ||
                      item.editorialRevision ||
                      item.pendingMedia) && (
                      <div className={hub.notes}>
                        <ReturnedBusinessNote business={item} />
                        {item.revisionRejection && (
                          <p>Razlog odbijanja izmjena: {item.revisionRejection}</p>
                        )}
                        {(item.editorialRevision || item.pendingMedia) && (
                          <BusinessChanges business={item} categories={categories} />
                        )}
                      </div>
                    )}
                    {item.status !== "archived" && (
                      <div className={hub.group}>
                        <h3>{opened ? t("Tvoja djelatnost") : t("Podaci")}</h3>
                        <div className={hub.rows}>
                          <button
                            type="button"
                            className={hub.row}
                            disabled={locked || loading}
                            onClick={() => {
                              setEditing(item);
                              setError("");
                              setNotice("");
                              setBookingNote("");
                            }}
                          >
                            <Icon name="doc" aria-hidden="true" />
                            <span>
                              {t("Osnovni podaci")}
                              <small>{t("Naziv, opis, kontakt i lokacija")}</small>
                            </span>
                            <Icon name="chevron" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={hub.row}
                            disabled={locked || loading}
                            onClick={() => {
                              detailsFromList.current = true;
                              setDetailsBusiness(item);
                              setError("");
                              setNotice("");
                            }}
                          >
                            <Icon name="clock" aria-hidden="true" />
                            <span>
                              {t("Radno vrijeme")}
                              <small>{t("Dani, sati i pogodnosti")}</small>
                            </span>
                            <Icon name="chevron" aria-hidden="true" />
                          </button>
                          {/* Only food and meat businesses have a menu; stays and rentals never. */}
                          {!stays &&
                            !cars &&
                            hasMenuCategory(categories, item.categoryId, item.subcategoryId) && (
                              <Link
                                className={hub.row}
                                href={`/nalog/jelovnik?djelatnost=${item.id}`}
                              >
                                <Icon name="coffee" aria-hidden="true" />
                                <span>
                                  {t("Jelovnik i meso")}
                                  <small>{t("Jela, cijene i porijeklo mesa")}</small>
                                </span>
                                <Icon name="chevron" aria-hidden="true" />
                              </Link>
                            )}
                          <button
                            type="button"
                            className={hub.row}
                            disabled={locked || loading}
                            onClick={() => {
                              setMediaBusiness(item);
                              setError("");
                              setNotice("");
                              setBookingNote("");
                            }}
                          >
                            <Icon name="layers" aria-hidden="true" />
                            <span>
                              {t("Slike")}
                              <small>{t("Logo, naslovna i galerija")}</small>
                            </span>
                            <Icon name="chevron" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                    {((item.status === "archived" ? item.hasStayUnits : stays) ||
                      (item.status === "archived" ? item.hasRentalVehicles : cars) ||
                      (item.status !== "archived" && !stays && !cars)) && (
                      <div className={hub.group}>
                        <h3>Booking</h3>
                        <div className={hub.rows}>
                          {(item.status === "archived" ? item.hasStayUnits : stays) && (
                            <button
                              type="button"
                              className={hub.row}
                              disabled={locked || loading}
                              onClick={() => setStayBusiness(item)}
                            >
                              <Icon name="bed" aria-hidden="true" />
                              <span>
                                {t("Sobe i apartmani")}
                                <small>{t("Jedinice, zahtjevi i zauzetost")}</small>
                              </span>
                              <Icon name="chevron" aria-hidden="true" />
                            </button>
                          )}
                          {(item.status === "archived" ? item.hasRentalVehicles : cars) && (
                            <button
                              type="button"
                              className={hub.row}
                              disabled={locked || loading}
                              onClick={() => {
                                setRentalBusiness(item);
                                setError("");
                                setNotice("");
                                setBookingNote("");
                              }}
                            >
                              <Icon name="car" aria-hidden="true" />
                              <span>
                                {t("Automobili")}
                                <small>{t("Vozila, zahtjevi i zauzetost")}</small>
                              </span>
                              <Icon name="chevron" aria-hidden="true" />
                            </button>
                          )}
                          {item.status !== "archived" && !stays && !cars && (
                            <button
                              type="button"
                              className={hub.row}
                              disabled={locked || loading}
                              onClick={() => {
                                setBookingBusiness(item);
                                setError("");
                                setNotice("");
                                setBookingNote("");
                              }}
                            >
                              <Icon name="calendar" aria-hidden="true" />
                              <span>
                                {t("Zahtjevi i termini")}
                                <small>{t("Usluge, termini i zahtjevi")}</small>
                              </span>
                              <Icon name="chevron" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {item.status === "published" && opened && (
                      <div className={hub.group}>
                        <h3>{t("Rast")}</h3>
                        <div className={hub.rows}>
                          <Link className={hub.row} href={`/nalog/analitika?djelatnost=${item.id}`}>
                            <Icon name="chart" aria-hidden="true" />
                            <span>
                              {t("Analitika")}
                              <small>{t("Pregledi, dodiri i odakle ljudi dolaze")}</small>
                            </span>
                            <Icon name="chevron" aria-hidden="true" />
                          </Link>
                          {item.ownerId === expectedAccountId && (
                            <Link className={hub.row} href={`/nalog/reels?djelatnost=${item.id}`}>
                              <Icon name="play" aria-hidden="true" />
                              <span>
                                {t("Moji reels")}
                                <small>{t("Kratki video djelatnosti")}</small>
                              </span>
                              <Icon name="chevron" aria-hidden="true" />
                            </Link>
                          )}
                          {memberFacts?.sponsored && (
                            <Link
                              className={hub.row}
                              href={`${sponsoredPath}?djelatnost=${item.id}`}
                            >
                              <Icon name="star" aria-hidden="true" />
                              <span>
                                {t("Sponzorisano")}
                                <small>{t("Istakni djelatnost za Ahi kredite")}</small>
                              </span>
                              <Icon name="chevron" aria-hidden="true" />
                            </Link>
                          )}
                        </div>
                      </div>
                    )}
                    {item.status === "published" &&
                      !opened &&
                      item.ownerId === expectedAccountId && (
                        <div className={hub.group}>
                          <h3>{t("Vidljivost")}</h3>
                          <div className={hub.rows}>
                            <Link className={hub.row} href={`/nalog/reels?djelatnost=${item.id}`}>
                              <Icon name="play" aria-hidden="true" />
                              <span>Reels</span>
                              <Icon name="chevron" aria-hidden="true" />
                            </Link>
                          </div>
                        </div>
                      )}
                    <div className={hub.group}>
                      <h3>{t("Stanje")}</h3>
                      <div className={hub.rows}>
                        {(item.status === "draft" || (isOwner && item.status === "pending")) &&
                          !businessSuspended(item) && (
                            <button
                              type="button"
                              className={hub.row}
                              data-main
                              disabled={locked || loading}
                              onClick={() => move(item, "publish")}
                            >
                              <Icon name="check" aria-hidden="true" />
                              <span>{isOwner ? t("Objavi") : t("Pošalji na pregled")}</span>
                            </button>
                          )}
                        {isOwner && (item.editorialRevision || item.pendingMedia) && (
                          <>
                            <button
                              type="button"
                              className={hub.row}
                              data-main
                              disabled={locked || loading}
                              onClick={() => void move(item, "approve-changes")}
                            >
                              <Icon name="check" aria-hidden="true" />
                              <span>{t("Odobri izmjene")}</span>
                            </button>
                            <button
                              type="button"
                              className={hub.row}
                              disabled={locked || loading}
                              onClick={() => {
                                setRejectRevision(true);
                                setReturning(item);
                                setReturnReason("");
                                setError("");
                                setNotice("");
                              }}
                            >
                              <Icon name="close" aria-hidden="true" />
                              <span>{t("Odbij izmjene")}</span>
                            </button>
                          </>
                        )}
                        {isOwner && ["pending", "published"].includes(item.status) && (
                          <button
                            type="button"
                            className={hub.row}
                            disabled={locked || loading}
                            onClick={() => {
                              setRejectRevision(false);
                              setReturning(item);
                              setReturnReason("");
                              setError("");
                              setNotice("");
                            }}
                          >
                            <Icon name="refresh" aria-hidden="true" />
                            <span>{t("Vrati u nacrt")}</span>
                          </button>
                        )}
                        {item.status !== "archived" ? (
                          <button
                            type="button"
                            className={hub.row}
                            disabled={locked || loading}
                            onClick={() => move(item, "archive")}
                          >
                            <Icon name="block" aria-hidden="true" />
                            <span>
                              {t("Arhiviraj")}
                              <small>{t("Sakriva djelatnost; može se vratiti")}</small>
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={hub.row}
                            disabled={locked || loading}
                            onClick={() => move(item, "recover")}
                          >
                            <Icon name="refresh" aria-hidden="true" />
                            <span>{t("Vrati u nacrte")}</span>
                          </button>
                        )}
                      </div>
                      {expectedAccountId && (isOwner || expectedAccountId === item.ownerId) && (
                        <div className={hub.delete}>
                          <BusinessDeleteAction
                            business={item}
                            accountId={expectedAccountId}
                            disabled={locked || loading}
                            onDeleted={() => {
                              setItems(
                                (current) => current?.filter((b) => b.id !== item.id) ?? null,
                              );
                              setRefresh((value) => value + 1);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {member && !opened && items && (
            <ListTools
              archived={archived}
              disabled={locked || loading}
              onArchived={(next) => {
                setFilter(next ? "archived" : "active");
                setPage(1);
              }}
              onRefresh={() => {
                setError("");
                setRefresh((value) => value + 1);
              }}
            />
          )}
          {!loginRequired && !opened && !onlyBusinessId && (page > 1 || canContinue) && (
            <div className={styles.pagination}>
              <button
                type="button"
                className={styles.secondary}
                disabled={page === 1 || locked || loading}
                onClick={() => setPage(page - 1)}
              >
                {t("Prethodna")}
              </button>
              <span>{page}</span>
              <button
                type="button"
                className={styles.secondary}
                disabled={!canContinue || locked || loading}
                onClick={() => setPage(page + 1)}
              >
                {t("Sljedeća")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
