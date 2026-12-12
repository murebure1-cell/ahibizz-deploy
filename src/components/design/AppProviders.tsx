"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { contentPaths } from "../../lib/admin-navigation";
import { administrationArea } from "../../lib/header-navigation";
import { AppAppearance } from "../appearance/AppAppearance";
import { FavoritesProvider } from "../favorites/FavoritesProvider";
import { DeviceLocationProvider } from "../location/DeviceLocation";
import { NavigationProgress } from "../NavigationProgress";
import { TabBar } from "../navigation/TabBar";
import { PageTransitions } from "../PageTransitions";
import { PullToRefresh } from "../PullToRefresh";
import { AppPwaProvider } from "../pwa/AppPwa";
import { ToastProvider } from "../ui/Toast";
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
      {header}
      <FavoritesProvider>{children}</FavoritesProvider>
      {/* The administration and the content have no site footer (prototype v5). */}
      {!administrationArea(pathname) && footer}
      <Suspense>
        <PullToRefresh />
      </Suspense>
      <Suspense>
        <TabBar />
      </Suspense>
    </>
  );
}
