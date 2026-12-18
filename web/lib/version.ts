"use client";

import { reportProblem } from "./report";

/*
 * After each deploy the server gives save buttons new internal IDs, so a copy of the app left open
 * from before (common with a home-screen app on iPhone) can't save any more. These helpers spot that
 * and reload the app onto the new version.
 */
const MINE = process.env.NEXT_PUBLIC_BUILD;

/** True (and reloads the page) when the server is running a newer build than this page. */
export async function reloadIfOutdated(): Promise<boolean> {
  try {
    const r = await fetch("/api/version", { cache: "no-store" });
    const { v } = (await r.json()) as { v?: string };
    if (v && MINE && v !== MINE) {
      location.reload();
      return true;
    }
  } catch {
    // offline: nothing to compare
  }
  return false;
}

/** The message to show when a save fails, reloading first if the app is out of date. */
export async function saveFailed(e: unknown): Promise<string> {
  if (await reloadIfOutdated()) return "The app was updated. Reloading, then please save again.";
  if (!navigator.onLine) return "You're offline. Connect to the internet and save again.";
  reportProblem("save", e);
  const msg = (e as Error)?.message ?? "";
  // Messages we write ourselves are safe to show; hide technical ones.
  return /^[A-Z][^{}<>]{0,140}$/.test(msg) && !/server action|fetch|digest/i.test(msg) ? `Couldn't save: ${msg}` : "Couldn't save. Please try again.";
}
