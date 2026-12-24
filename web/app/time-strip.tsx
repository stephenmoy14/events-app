"use client";

import { useEffect, useRef, useState } from "react";
import { StayLink } from "./stay-link";

export type TimeSlot = { hour: number | null; n: number }; // hour null = all-day listings

const label = (h: number | null) => (h === null ? "All day" : `${h % 12 || 12}${h < 12 ? "am" : "pm"}`);

/**
 * The day's hours as a strip under the day strip, like a second row of stops: tap one to jump
 * to the first event at that hour instead of scrolling through a long day. The hour you're
 * looking at stays lit as you scroll. When the day has more events than are on the page,
 * "Later" loads the rest (they're the latest ones).
 */
export function TimeStrip({ slots, moreHref, moreCount }: { slots: TimeSlot[]; moreHref?: string; moreCount?: number }) {
  const [current, setCurrent] = useState<number | null | undefined>(undefined);
  const strip = useRef<HTMLOListElement>(null);
  // The hour just tapped: it stays lit while the page glides there, and at the very bottom of
  // the page (where the last hours can't reach the top of the screen).
  const jumped = useRef<{ hour: number | null; until: number } | null>(null);

  const firstAt = (hour: number | null): HTMLElement | null => {
    const items = [...document.querySelectorAll<HTMLElement>(".line .stop > ul.events > li.event")];
    if (hour === null) return items[0] ?? null;
    return items.find((li) => li.dataset.hour != null && Number(li.dataset.hour) >= hour) ?? null;
  };
  const topOffset = () => (document.querySelector(".strips")?.getBoundingClientRect().bottom ?? 0) + 8;

  // Which hour is at the top of the screen.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const items = [...document.querySelectorAll<HTMLElement>(".line .stop > ul.events > li.event")];
      const line = topOffset() + 4;
      let at: HTMLElement | undefined;
      for (const li of items) {
        if (li.getBoundingClientRect().top <= line) at = li;
        else break;
      }
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      if (jumped.current && (atBottom || Date.now() < jumped.current.until)) return setCurrent(jumped.current.hour);
      jumped.current = null;
      if (!at) return setCurrent(undefined);
      const h = at.dataset.hour != null ? Number(at.dataset.hour) : null;
      // The slot that holds this hour (the last one at or before it).
      const slot = h === null ? slots.find((s) => s.hour === null) : [...slots].reverse().find((s) => s.hour !== null && s.hour <= h);
      setCurrent(slot ? slot.hour : undefined);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); };
  }, [slots]);

  // Keep the lit hour in view inside the strip (sideways only).
  useEffect(() => {
    const list = strip.current;
    const on = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !on) return;
    const li = on.parentElement as HTMLElement;
    if (li.offsetLeft < list.scrollLeft || li.offsetLeft + li.clientWidth > list.scrollLeft + list.clientWidth) {
      list.scrollTo({ left: li.offsetLeft - list.clientWidth / 2 + li.clientWidth / 2, behavior: "smooth" });
    }
  }, [current]);

  if (slots.length < 2 && !moreHref) return null;

  const jump = (hour: number | null) => {
    const li = firstAt(hour);
    if (!li) return;
    setCurrent(hour);
    jumped.current = { hour, until: Date.now() + 1200 };
    window.scrollTo({ top: window.scrollY + li.getBoundingClientRect().top - topOffset(), behavior: "smooth" });
    li.querySelector<HTMLElement>("a.title")?.focus({ preventScroll: true });
  };

  return (
    <nav className="time-strip" aria-label="Jump to a time">
      <ol ref={strip}>
        {slots.map((s) => (
          <li key={s.hour ?? "all"}>
            <button type="button" onClick={() => jump(s.hour)} aria-current={current === s.hour ? "time" : undefined}
              aria-label={`${label(s.hour)}: ${s.n} ${s.n === 1 ? "event" : "events"}`}>
              <span className="t">{label(s.hour)}</span>
              <span className="n">{s.n}</span>
            </button>
          </li>
        ))}
        {moreHref ? (
          <li>
            <StayLink href={moreHref} className="later" busyLabel={<span className="t">Loading…</span>}>
              <span className="t">Later</span>
              <span className="n">+{moreCount}</span>
            </StayLink>
          </li>
        ) : null}
      </ol>
    </nav>
  );
}
