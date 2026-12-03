"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Events", match: (p: string) => p === "/" || p.startsWith("/e/") },
  { href: "/classics", label: "Classics", match: (p: string) => p.startsWith("/classics") || p.startsWith("/c/") },
  { href: "/saved", label: "Saved", match: (p: string) => p.startsWith("/saved") },
  { href: "/lists", label: "Lists", match: (p: string) => p.startsWith("/lists") || p.startsWith("/l/") },
];

/** Section tabs; the current one is underlined in flag blue. */
export function NavTabs() {
  const path = usePathname() ?? "/";
  return (
    <nav className="tabs" aria-label="Sections">
      {TABS.map((t) => {
        const on = t.match(path);
        return (
          <Link key={t.href} href={t.href} className={on ? "tab on" : "tab"} aria-current={on ? "page" : undefined}>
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
