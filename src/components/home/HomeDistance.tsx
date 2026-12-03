"use client";

import { Component, type ReactNode } from "react";
import { initialLocationPoint } from "../../lib/business-location";
import { distanceLabel } from "../../lib/business-map";
import { distanceMetres } from "../../lib/device-location";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { useDeviceLocation } from "../location/DeviceLocation";
import styles from "./home-cards.module.css";

/**
 * The distance to a business, only when the device already knows where the visitor is. It
 * reads the shared location passively: it never asks for the position and never starts GPS.
 * Nothing while the point or the business's coordinates are unknown.
 *
 * With `chip` it is a small frosted chip over a card's photo; `chip` is the class that places it.
 * The chip is drawn only around a label, so an empty pill never shows.
 */
export function HomeDistance({
  latitude,
  longitude,
  prefix = "",
  chip,
}: {
  latitude: number | null | undefined;
  longitude: number | null | undefined;
  /** Text before the distance when it is shown, e.g. " · " in a line of facts. */
  prefix?: string;
  /** Show it as a chip over the photo; the class positions the chip in its card. */
  chip?: string;
}) {
  if (latitude == null || longitude == null) return null;
  return (
    <Quiet>
      <Distance latitude={latitude} longitude={longitude} prefix={prefix} chip={chip} />
    </Quiet>
  );
}

function Distance({
  latitude,
  longitude,
  prefix,
  chip,
}: {
  latitude: number;
  longitude: number;
  prefix: string;
  chip?: string;
}) {
  const { locale } = useI18n();
  const location = useDeviceLocation();
  const business = initialLocationPoint(latitude, longitude);
  if (!location.point || !business) return null;
  const label = distanceLabel(distanceMetres(location.point, business), locale);
  if (!label) return null;
  if (chip !== undefined)
    return (
      <span className={`${styles.photoChip} ${chip}`} data-design="distance-chip">
        <Icon name="pin" />
        <bdi>{label}</bdi>
      </span>
    );
  return (
    <>
      {prefix}
      <bdi>{label}</bdi>
    </>
  );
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
