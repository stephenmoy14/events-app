"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

/**
 * Instant feedback when you tap a link: a thin bar under the top bar and the page dims until
 * the next page arrives. New sections (Events → Classics, another city) also show a loading
 * skeleton right away (the loading.tsx files).
 */
export function NavProgress() {
  const path = usePathname();
  const search = useSearchParams();

  // Arrived: stop showing progress.
  useEffect(() => {
    document.documentElement.removeAttribute("data-nav");
  }, [path, search]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented && !(e.target as Element | null)?.closest?.(".city-menu")) return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname.startsWith("/api/")) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      document.documentElement.setAttribute("data-nav", "");
      clearTimeout(timer);
      timer = setTimeout(() => document.documentElement.removeAttribute("data-nav"), 10_000);
    };
    document.addEventListener("click", onClick);
    return () => { document.removeEventListener("click", onClick); clearTimeout(timer); };
  }, []);
  return null;
}
