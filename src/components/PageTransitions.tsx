"use client";

import { useEffect } from "react";
import { installPageTransitions } from "../lib/view-transition";

/**
 * The app's page changes (AnimRacunar) and the step back from a business page into its card
 * (AnimKartica), started once for the whole app. It draws nothing; a browser without View
 * Transitions, or a person who asks for less motion, navigates as before.
 */
export function PageTransitions() {
  useEffect(() => installPageTransitions(), []);
  return null;
}
