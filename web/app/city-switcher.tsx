"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type MouseEvent as ClickEvent, useEffect, useRef, useState } from "react";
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
 * (Groups, Just me) used the cookie as it was when the site first loaded: the top bar lives in the
 * root layout and doesn't reload between pages, so after switching to New York those pages still
 * showed Chicago. Now they follow the city you were last on.
 */
/** Switch the remembered city without leaving the page (Groups, Just me). */
function rememberCity(slug: CitySlug) {
  try { document.cookie = `${CITY_COOKIE}=${slug}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`; } catch {}
  lastSeen = slug;
  window.dispatchEvent(new CustomEvent("citychange", { detail: slug }));
}

// Settings that mean the same thing in every city; the rest (neighborhoods, search, pins) don't carry over.
const KEEP_EVENTS = ["when", "from", "to", "day", "cat", "price", "time", "wkend", "pop"];
const KEEP_PLAN = ["date", "t", "r"];
function keep(search: string, names: string[] | null): string {
  const from = new URLSearchParams(search);
  const to = new URLSearchParams();
  from.forEach((v, k) => { if (!names || names.includes(k)) to.append(k, v); });
  const q = to.toString();
  return q ? `?${q}` : "";
}

/**
 * Where switching to `slug` goes from here: the same section in the other city (Classics stays
 * Classics, Plan stays Plan), or null to stay on this page (Groups, Just me).
 */
export function switchTarget(slug: CitySlug, path: string, search: string): string | null {
  const [, first = "", ...rest] = path.split("/");
  const section = rest.join("/");
  if (isCitySlug(first)) {
    if (section === "") return `/${slug}${keep(search, KEEP_EVENTS)}`;
    if (section === "classics") return `/${slug}/classics${keep(search, null)}`;
    if (section === "night" || section === "plan") return `/${slug}/night${keep(search, KEEP_PLAN)}`;
    return `/${slug}/${section}`;
  }
  if (first === "e" || first === "") return `/${slug}`;
  if (first === "c") return `/${slug}/classics`;
  return null;
}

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
  useEffect(() => {
    const on = (e: Event) => setFromCookie((e as CustomEvent<CitySlug>).detail);
    window.addEventListener("citychange", on);
    return () => window.removeEventListener("citychange", on);
  }, []);
  return inPath ?? lastSeen ?? fromCookie;
}

/** "✶ Chicago ▾": shows the current city and switches to another. */
export function CitySwitcher({ remembered }: { remembered?: string }) {
  const city = useCurrentCity(remembered);
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname() ?? "/";
  const router = useRouter();
  const go = (e: ClickEvent, slug: CitySlug) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (ref.current) ref.current.open = false;
    const to = switchTarget(slug, path, window.location.search);
    if (to) router.push(to);
    else rememberCity(slug);
  };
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
          <Link key={c.slug} href={switchTarget(c.slug, path, "") ?? `/${c.slug}`} role="menuitem" className={c.slug === city ? "on" : undefined}
            onClick={(e) => go(e, c.slug)}>
            {c.name}{c.live ? "" : " (preview)"}
          </Link>
        ))}
        <Link href="/?pick=1" role="menuitem" className="all">All cities</Link>
      </div>
    </details>
  );
}
