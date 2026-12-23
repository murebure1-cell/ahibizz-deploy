"use client";
import { useMemo } from "react";
import type { AccountOverviewFacts } from "../../lib/account-overview";
import type { bookingRequest } from "../../lib/booking-client";
import type { MessagingRequest } from "../../lib/messaging-client";
import type { VisualDesign } from "../../lib/visual-design";
import { AccountHome } from "../account/AccountHome";
import { AccountSummary } from "../account/AccountOverview";
import account from "../account/account.module.css";
import { useWide } from "../account/use-wide";
import { AuthForm } from "../auth/AuthForm";
import { PublicBooking } from "../booking/PublicBooking";
import { DirectoryResultCard } from "../directory/DirectoryResultCard";
import { DirectorySearchForm } from "../directory/DirectorySearchForm";
import { PublicBusinessProfile } from "../directory/PublicBusinessProfile";
import search from "../directory/public-search.module.css";
import { HomeCategoryRow } from "../home/HomeCategoryRow";
import { HomeBusinessRail, HomeSurface } from "../home/HomeSurface";
import { MessagingInbox } from "../messaging/MessagingInbox";
import { PersonalProfileCard } from "../people/PersonalProfileCard";
import { useBookingPreview } from "../preview/BookingPreviewState";
import { previewBusinesses } from "../preview/data";
import { useMessagingPreview } from "../preview/MessagingPreviewState";
import { usePeoplePreview } from "../preview/PeoplePreviewState";
import { previewPublicBusiness } from "../preview/public-view";
import type { SimulatorScreen } from "./simulator";

const businesses = previewBusinesses.map(previewPublicBusiness);
const categories = [
  { id: "beauty", label: "Za tebe", icon: "heart", href: "/pretraga?categoryId=beauty" },
  { id: "home", label: "Za dom", icon: "home", href: "/pretraga?categoryId=home" },
  { id: "food", label: "Hrana i piće", icon: "coffee", href: "/pretraga?categoryId=food" },
  { id: "service", label: "Usluge", icon: "shop", href: "/pretraga?categoryId=service" },
] as const;
const cardList = businesses.map((business) => (
  <DirectoryResultCard key={business.id} preview business={business} />
));
const first = businesses[0];
// The drawn rows with the fixture businesses; the banner has no fixture, so its slot is empty.
const rowSlots = {
  restaurants: (
    <HomeCategoryRow
      id="restaurants"
      title="Restorani"
      href="/pretraga?categoryId=food"
      businesses={businesses}
      preview
    />
  ),
  health: (
    <HomeCategoryRow
      id="health"
      title="Ljepota i njega"
      href="/pretraga?categoryId=beauty"
      businesses={businesses.slice(0, 1)}
      preview
    />
  ),
  women: (
    <HomeCategoryRow
      id="women"
      title="Za žene"
      href="/pretraga?zene=1"
      businesses={businesses.slice(1)}
      preview
    />
  ),
  sponsored: null,
};
const ownBusinesses = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    title: "Pekara Zlatno zrno",
    status: "published",
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    title: "Zlatno zrno catering",
    status: "pending",
  },
] as const;
const accountFacts: Omit<AccountOverviewFacts, "accountId"> = {
  joinedAt: "2026-11-01T09:00:00Z",
  businesses: 2,
  businessList: [...ownBusinesses],
  package: "business",
  businessLimit: 10,
  unreadThreads: 1,
  promotedBusinesses: 1,
  home: {
    week: { views: 128, bookings: 6, contacts: 14 },
    waiting: [
      {
        kind: "message",
        at: "2026-12-20T09:00:00Z",
        href: "/nalog?odjeljak=poruke",
        name: "Amra",
        text: "Selam, radite li u petak?",
        content: "text",
      },
    ],
    requests: 0,
    businesses: ownBusinesses.map((business) => ({
      ...business,
      category: "Hrana i piće",
      changes: false,
      suspended: false,
    })),
  },
};
const sampleThreadTarget = { kind: "person", targetId: "preview-designer" } as const;
function FixtureBooking() {
  const api = useBookingPreview();
  const request = useMemo<typeof bookingRequest>(
    () =>
      (path, options = {}) => {
        if (options.method && options.method !== "GET")
          return Promise.reject(new Error("preview_read_only"));
        return api.customerRequest(path, options);
      },
    [api],
  );
  return (
    <PublicBooking
      preview
      expectedAccountId="00100000-0000-4000-8000-000000000002"
      businessId="forma"
      configuration={api.getConfig("forma")}
      request={request}
    />
  );
}
function FixtureInbox() {
  const { api, ready } = useMessagingPreview();
  const person = usePeoplePreview();
  const request = useMemo<MessagingRequest>(
    () =>
      (path, options = {}) => {
        // The simulated conversation is seeded in memory. No other write is available to controls.
        if (options.method && options.method !== "GET" && path !== "threads")
          return Promise.reject(new Error("preview_read_only"));
        return api.request(path, options);
      },
    [api],
  );
  return ready ? (
    <MessagingInbox
      preview
      request={request}
      expectedAccountId={person.getProfile().id}
      initialTarget={sampleThreadTarget}
    />
  ) : null;
}
export function SimulatorScreens({
  screen,
  design,
}: {
  screen: SimulatorScreen;
  design: VisualDesign;
}) {
  const person = usePeoplePreview();
  const wide = useWide();
  if (screen === "home")
    return (
      <HomeSurface
        design={design}
        searchAction="/pretraga"
        placeField="mjesto"
        categories={categories}
        featuredHref="/pretraga"
        featured={cardList}
        newest={cardList.slice(0, 1)}
        nearbyControl={<span>Tuzla</span>}
        nearby={<HomeBusinessRail label="Djelatnosti u blizini" cards={cardList.slice(1)} />}
        slots={rowSlots}
      />
    );
  if (screen === "auth") return <AuthForm mode="sign-in" available />;
  if (screen === "search")
    return (
      <main className={search.page}>
        <h1 className={search.srOnly}>Pretraga djelatnosti</h1>
        <DirectorySearchForm
          query=""
          city=""
          categoryId=""
          subcategoryId=""
          categories={categories.map((c) => ({ id: c.id, name: c.label, parentId: null }))}
        />
        <div className={search.grid}>{cardList}</div>
      </main>
    );
  if (screen === "business" && first)
    return (
      <PublicBusinessProfile preview business={{ ...first, latitude: null, longitude: null }}>
        <FixtureBooking />
      </PublicBusinessProfile>
    );
  const profile = person.getProfile();
  if (screen === "profile")
    return (
      <main className={search.page}>
        <PersonalProfileCard profile={profile} photoUrl={null} coverUrl={null} />
      </main>
    );
  if (screen === "booking")
    return (
      <main className={search.page}>
        <FixtureBooking />
      </main>
    );
  const facts = { ...accountFacts, accountId: profile.id };
  return (
    <main className={account.layout}>
      <section className={account.content} data-design="account-panel">
        {screen === "messages" ? (
          <FixtureInbox />
        ) : wide ? (
          <AccountHome accountId={profile.id} name={profile.name} facts={facts} />
        ) : (
          <AccountSummary
            facts={facts}
            name={profile.name}
            profile={profile}
            onSection={() => {}}
            onAddBusiness={() => {}}
          />
        )}
      </section>
    </main>
  );
}
