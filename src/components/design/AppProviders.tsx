"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { contentPaths } from "../../lib/admin-navigation";
import { AppAppearance } from "../appearance/AppAppearance";
import { FavoritesProvider } from "../favorites/FavoritesProvider";
import { DeviceLocationProvider } from "../location/DeviceLocation";
import { MobileDock } from "../MobileDock";
import { NavigationProgress } from "../NavigationProgress";
import { PageTransitions } from "../PageTransitions";
import { PullToRefresh } from "../PullToRefresh";
import { AppPwaProvider } from "../pwa/AppPwa";
import { ToastProvider } from "../ui/Toast";
import { VisitTrail } from "../ViewBeacon";
import { ImageArrival } from "./ImageArrival";

export const designerFramePath = contentPaths.designFrame;

export function AppProviders({ children }: { children: ReactNode }) {
  if (usePathname() === designerFramePath) return <>{children}</>;
  return (
    <AppAppearance>
      <Suspense>
        <NavigationProgress />
      </Suspense>
      <ImageArrival />
      <VisitTrail />
      <PageTransitions />
      <DeviceLocationProvider>
        <AppPwaProvider>
          <ToastProvider>{children}</ToastProvider>
        </AppPwaProvider>
      </DeviceLocationProvider>
    </AppAppearance>
  );
}

export function PublicShell({
  children,
  header,
  footer,
  stylesheet,
}: {
  children: ReactNode;
  header: ReactNode;
  footer: ReactNode;
  stylesheet: ReactNode;
}) {
  const pathname = usePathname();
  if (pathname === designerFramePath) return <>{children}</>;
  return (
    <>
      {pathname !== contentPaths.design && stylesheet}
      {/* The frame fills the screen, so on a short page the footer stands at the bottom. */}
      <div className="app-frame">
        {header}
        <div className="app-frame-main">
          <FavoritesProvider>{children}</FavoritesProvider>
        </div>
        {footer}
      </div>
      <Suspense>
        <PullToRefresh />
      </Suspense>
      <Suspense>
        <MobileDock />
      </Suspense>
    </>
  );
}
