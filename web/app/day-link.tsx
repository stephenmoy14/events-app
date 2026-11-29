"use client";

import Link from "next/link";

/**
 * A link to another day. The page stays put unless you've scrolled down past the top of the
 * list; then it brings the list's top back into view (under the pinned day strip).
 */
export function DayLink({ href, children, ...rest }: React.ComponentProps<typeof Link> & { href: string }) {
  return (
    <Link
      {...rest}
      href={href}
      scroll={false}
      onClick={() => {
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
