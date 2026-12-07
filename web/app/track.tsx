"use client";

import { useEffect } from "react";

/** Counts one action (no personal data). Fire and forget; a failure never shows. */
export function track(action: string, city?: string) {
  try {
    city ??= window.location.pathname.split("/")[1] || undefined;
    const body = JSON.stringify({ a: action, c: city });
    if (!navigator.sendBeacon?.("/api/night", body)) {
      fetch("/api/night", { method: "POST", body, keepalive: true }).catch(() => {});
    }
  } catch {}
}

/** Counts once when the page opens. */
export function Track({ action, city }: { action: string; city?: string }) {
  useEffect(() => { track(action, city); }, [action, city]);
  return null;
}

/**
 * Counts clicks on anything marked data-track="<action>" (city from data-city, else the
 * address). Lives once in the root layout.
 */
export function TrackClicks({ city }: { city?: string }) {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("[data-track]") as HTMLElement | null;
      if (!el?.dataset.track) return;
      const where = (el.closest("[data-city]") as HTMLElement | null)?.dataset.city;
      track(el.dataset.track, where || city);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [city]);
  return null;
}
