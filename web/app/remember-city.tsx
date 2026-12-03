"use client";

import { useEffect } from "react";
import { CITY_COOKIE } from "@/lib/cities";

/** Remembers the city you're browsing, so the plain address and the top bar open it next time. */
export function RememberCity({ slug }: { slug: string }) {
  useEffect(() => {
    try {
      document.cookie = `${CITY_COOKIE}=${slug}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    } catch {}
  }, [slug]);
  return null;
}
