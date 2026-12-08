"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CITIES, CITY_COOKIE, type CitySlug, isCitySlug } from "@/lib/cities";

// The last city seen in the address during this visit. Only set in the browser: on the server
// a module-level value would be shared between visitors.
let lastSeen: CitySlug | null = null;

/** The city cookie as the browser has it now (it changes as you browse). */
function cookieCity(): CitySlug | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${CITY_COOKIE}=([^;]+)`));
  return m && isCitySlug(m[1]) ? m[1] : null;
}

/**
 * The city from the address (/chicago/…), else the last one you browsed. Pages without a city
 * (Saved, Lists) used the cookie as it was when the site first loaded: the top bar lives in the
 * root layout and doesn't reload between pages, so after switching to New York those pages still
 * showed Chicago. Now they follow the city you were last on.
 */
export function useCurrentCity(remembered?: string): CitySlug | null {
  const first = (usePathname() ?? "/").split("/")[1];
  const inPath = isCitySlug(first) ? first : null;
  const [fromCookie, setFromCookie] = useState<CitySlug | null>(isCitySlug(remembered) ? remembered : null);
  if (inPath && typeof window !== "undefined") lastSeen = inPath;
  useEffect(() => {
    // After the page's own effects (RememberCity writes the cookie on city pages).
    const t = setTimeout(() => { const c = cookieCity(); if (c) setFromCookie(c); }, 0);
    return () => clearTimeout(t);
  }, [first]);
  return inPath ?? lastSeen ?? fromCookie;
}

/** "✶ Chicago ▾": shows the current city and switches to another. */
export function CitySwitcher({ remembered }: { remembered?: string }) {
  const city = useCurrentCity(remembered);
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname() ?? "/";
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  useEffect(() => { if (ref.current) ref.current.open = false; }, [path]);

  const others = Object.values(CITIES).filter((c) => c.live || c.slug === city);
  return (
    <details className="city-switch" ref={ref}>
      <summary className="brand" aria-label={city ? `${CITIES[city].name}: switch city` : "Pick a city"}>
        <span aria-hidden="true" className={city ? `brand-star star-${city}` : "brand-star none"}>✶</span> {city ? CITIES[city].name : "All cities"}
        <span className="caret" aria-hidden="true">▾</span>
      </summary>
      <div className="city-menu" role="menu">
        {others.map((c) => (
          <Link key={c.slug} href={`/${c.slug}`} role="menuitem" className={c.slug === city ? "on" : undefined}>
            {c.name}{c.live ? "" : " (preview)"}
          </Link>
        ))}
        <Link href="/?pick=1" role="menuitem" className="all">All cities</Link>
      </div>
    </details>
  );
}
