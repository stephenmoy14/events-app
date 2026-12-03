"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { CITIES, type CitySlug, isCitySlug } from "@/lib/cities";

/** The city from the address (/chicago/…), else the one remembered on this device. */
export function useCurrentCity(remembered?: string): CitySlug | null {
  const first = (usePathname() ?? "/").split("/")[1];
  if (isCitySlug(first)) return first;
  return isCitySlug(remembered) ? remembered : null;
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
