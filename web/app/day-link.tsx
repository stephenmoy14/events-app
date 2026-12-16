"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * A link to another day. The page stays put unless you've scrolled down past the top of the
 * list; then it brings the list's top back into view (under the pinned day strip).
 *
 * The tapped day lights up right away (data-picked) and the list dims until the new day's
 * events arrive. Not prefetched: a prefetched link shows the loading skeleton, which loses
 * the scroll position (see stay-link.tsx).
 */
export function DayLink({ href, children, onClick, ...rest }: React.ComponentProps<typeof Link> & { href: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const search = useSearchParams();
  useEffect(() => {
    ref.current?.removeAttribute("data-picked");
    ref.current?.closest(".stops, .strip, .pager")?.removeAttribute("data-picking");
  }, [search]);
  return (
    <Link
      {...rest}
      ref={ref}
      href={href}
      prefetch={false}
      scroll={false}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        document.documentElement.setAttribute("data-loading", "");
        // Light up the day that was tapped (the arrows and "Next day" light up the day they go to).
        const stops = document.getElementById("stops");
        stops?.querySelectorAll("[data-picked]").forEach((a) => a.removeAttribute("data-picked"));
        const target = stops?.querySelector<HTMLAnchorElement>(`a[href="${CSS.escape(href)}"]`) ?? null;
        if (stops && target) {
          stops.setAttribute("data-picking", "");
          target.setAttribute("data-picked", "");
          target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
        }
        const list = document.getElementById("events");
        if (!list) return;
        const top = list.getBoundingClientRect().top;
        if (top < 0) window.scrollTo({ top: window.scrollY + top, behavior: "instant" as ScrollBehavior });
      }}
    >
      {children}
    </Link>
  );
}
