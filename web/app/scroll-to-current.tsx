"use client";

import { useEffect, useRef } from "react";

/** Centers the current day in the horizontally scrolling strip (without moving the page). */
export function ScrollToCurrent({ listId, current }: { listId: string; current?: string }) {
  const started = useRef(false);
  useEffect(() => {
    const list = document.getElementById(listId);
    const cur = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !cur) return;
    const li = cur.parentElement as HTMLElement;
    const target = li.offsetLeft - list.clientWidth / 2 + li.clientWidth / 2;
    // First load: snap there. Later (arrows): glide, and only if the day is near the edge.
    const visible = li.offsetLeft >= list.scrollLeft && li.offsetLeft + li.clientWidth <= list.scrollLeft + list.clientWidth;
    if (!started.current) list.scrollLeft = target;
    else if (!visible || Math.abs(list.scrollLeft - target) > list.clientWidth / 3) list.scrollTo({ left: target, behavior: "smooth" });
    started.current = true;
  }, [listId, current]);
  return null;
}
