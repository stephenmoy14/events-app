"use client";

import { useEffect, useRef } from "react";

/**
 * Keeps the page where it is when the filters, the day or "Show more" load new results.
 *
 * After every navigation, Next.js checks whether the top of the page's first element is on
 * screen; if it isn't, it scrolls the window back to the very top (even with `scroll={false}`
 * on the link or router.push, when the new page comes back from the server). That was the
 * "everything goes back to the top" bug: scrolled down, the page's top was off screen.
 *
 * This invisible 1-pixel marker is the page's first element, and it rides along at the top of
 * the screen as you scroll, so the check always passes and nothing moves. It starts at the top
 * of the page, so arriving from another page still starts at the top.
 */
export function ScrollAnchor() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const place = () => {
      frame = 0;
      const parent = (el.offsetParent as HTMLElement | null) ?? document.body;
      const parentTop = parent.getBoundingClientRect().top + window.scrollY;
      el.style.top = `${Math.max(0, window.scrollY - parentTop + 1)}px`;
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(place); };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return <span ref={ref} className="scroll-anchor" aria-hidden="true" />;
}
