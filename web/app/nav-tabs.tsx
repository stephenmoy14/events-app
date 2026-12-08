"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCurrentCity } from "./city-switcher";

/** Section tabs; the current one is underlined in flag blue. Events and Classics are per city. */
export function NavTabs({ remembered }: { remembered?: string }) {
  const path = usePathname() ?? "/";
  const city = useCurrentCity(remembered);
  const base = city ? `/${city}` : "";
  // Before a city is chosen there is no Events or Classics to point at.
  const TABS = [
    ...(city ? [
      { href: base, label: "Events", match: (p: string) => p === base || p.startsWith("/e/") },
      { href: `${base}/classics`, label: "Classics", match: (p: string) => /^\/[a-z]+\/classics/.test(p) || p.startsWith("/c/") },
      { href: `${base}/night`, label: "Night out", match: (p: string) => /^\/[a-z]+\/(night|plan)/.test(p), track: "night_open_tab" },
    ] : []),
    { href: "/saved", label: "Saved", match: (p: string) => p.startsWith("/saved") },
    { href: "/lists", label: "Lists", match: (p: string) => p.startsWith("/lists") || p.startsWith("/l/") },
  ];
  return (
    <nav className="tabs" aria-label="Sections">
      {TABS.map((t) => {
        const on = t.match(path);
        return (
          <Link key={t.href} href={t.href} className={on ? "tab on" : "tab"} aria-current={on ? "page" : undefined}
            data-track={"track" in t && !on ? t.track : undefined}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Sign in, coming back to the page you were on. */
export function SignInLink() {
  return (
    <a
      href="/login"
      className="bar-link"
      onClick={(e) => {
        const here = window.location.pathname + window.location.search;
        if (here !== "/login") e.currentTarget.href = `/login?next=${encodeURIComponent(here)}`;
      }}
    >
      Sign in
    </a>
  );
}
