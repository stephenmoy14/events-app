"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * A link to the same page with other filters, a later page of results, or another day.
 *
 * The page stays exactly where it is while the new results load: no jump to the top and no
 * loading skeleton. (A prefetched link shows the section's loading.tsx skeleton the moment it's
 * tapped; the page shrinks to the skeleton's height, so the browser loses your scroll position.
 * That was the "Show more goes back to the top" bug. Without the prefetch, the old page stays
 * on screen until the new one is ready, like the filter form.)
 *
 * `busyLabel` replaces the text right away while the next page loads ("Loading 150 more…").
 */
export function StayLink({ busyLabel, children, onClick, className, ...rest }: React.ComponentProps<typeof Link> & {
  href: string;
  busyLabel?: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const search = useSearchParams();
  // The new page arrived.
  useEffect(() => setBusy(false), [search]);
  return (
    <Link
      {...rest}
      className={[className, busy ? "busy" : ""].filter(Boolean).join(" ") || undefined}
      prefetch={false}
      scroll={false}
      aria-busy={busy || undefined}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        setBusy(true);
        document.documentElement.setAttribute("data-loading", "");
        // Same address (nothing to load) or a failed load: don't stay busy forever.
        setTimeout(() => {
          setBusy(false);
          document.documentElement.removeAttribute("data-loading");
        }, 10_000);
      }}
    >
      {busy && busyLabel ? busyLabel : children}
    </Link>
  );
}

/** Clears the "loading" state the links above set, once the new page is on screen. */
export function LoadingDone() {
  const search = useSearchParams();
  useEffect(() => {
    document.documentElement.removeAttribute("data-loading");
  }, [search]);
  // Safety net: a load that never lands (same address, a failed request) can't leave the
  // page in its "loading" look for good.
  useEffect(() => {
    const root = document.documentElement;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = new MutationObserver(() => {
      clearTimeout(timer);
      if (root.hasAttribute("data-loading")) timer = setTimeout(() => root.removeAttribute("data-loading"), 8000);
    });
    watch.observe(root, { attributes: true, attributeFilter: ["data-loading"] });
    return () => { watch.disconnect(); clearTimeout(timer); };
  }, []);
  return null;
}
