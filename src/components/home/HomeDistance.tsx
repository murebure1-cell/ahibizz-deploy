"use client";

import { Component, type ReactNode } from "react";
import { initialLocationPoint } from "../../lib/business-location";
import { distanceLabel } from "../../lib/business-map";
import { distanceMetres } from "../../lib/device-location";
import { useI18n } from "../i18n/LocaleProvider";
import { useDeviceLocation } from "../location/DeviceLocation";

/**
 * The distance to a business, only when the device already knows where the visitor is. It
 * reads the shared location passively: it never asks for the position and never starts GPS.
 * Nothing while the point or the business's coordinates are unknown.
 */
export function HomeDistance({
  latitude,
  longitude,
  prefix = "",
}: {
  latitude: number | null | undefined;
  longitude: number | null | undefined;
  /** Text before the distance when it is shown, e.g. " · " in a line of facts. */
  prefix?: string;
}) {
  if (latitude == null || longitude == null) return null;
  return (
    <Quiet>
      <Distance latitude={latitude} longitude={longitude} prefix={prefix} />
    </Quiet>
  );
}

function Distance({
  latitude,
  longitude,
  prefix,
}: {
  latitude: number;
  longitude: number;
  prefix: string;
}) {
  const { locale } = useI18n();
  const location = useDeviceLocation();
  const business = initialLocationPoint(latitude, longitude);
  if (!location.point || !business) return null;
  const label = distanceLabel(distanceMetres(location.point, business), locale);
  return label ? (
    <>
      {prefix}
      <span dir="ltr">{label}</span>
    </>
  ) : null;
}

/** Outside the app's location provider (the design frame) the distance is simply left out. */
class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
