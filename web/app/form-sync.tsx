"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { lastChangeFromForm, markOtherNav } from "@/lib/form-nav";

/** The filters part of the page's address: what the boxes should show (day and page size aside). */
function filtersOf(k: string): string {
  const q = new URLSearchParams(k.split("?")[1] ?? "");
  q.delete("day");
  q.delete("limit");
  return [...q].map(([a, b]) => `${a}=${b}`).sort().join("&");
}

/**
 * Keeps the filter form's boxes in step with the page without ever redrawing the form.
 * See lib/form-nav for when it copies the page's filters in.
 *
 * Copying in is cheap: React has already put the page's filters in each box's
 * defaultChecked, so each box just takes that value. Then "filters:synced" tells the parts that
 * keep their own count (All boxes, regions, the map, the search box) to catch up.
 */
export function FormSync({ formId, k }: { formId: string; k: string }) {
  const seen = useRef(filtersOf(k));

  // Anything outside the form's own boxes that leads to new filters.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // Links anywhere (chips, "Show everything", "After work"). The calendar marks its own
      // taps as the form's, after this runs.
      if ((e.target as Element).closest?.("a[href]")) markOtherNav();
    };
    const onPop = () => markOtherNav();
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
    };
  }, []);

  useLayoutEffect(() => {
    // A new "When" switches off the old day and dates until its page arrives; this is it.
    document.getElementById(formId)?.querySelectorAll<HTMLInputElement>("input[data-range]").forEach((i) => (i.disabled = false));
    const now = filtersOf(k);
    if (now === seen.current) return;
    seen.current = now;
    if (lastChangeFromForm()) return; // the boxes on screen are already the truth
    const form = document.getElementById(formId) as HTMLFormElement | null;
    if (!form) return;
    for (const el of form.elements) {
      const i = el as HTMLInputElement;
      if (i.type === "checkbox" || i.type === "radio") i.checked = i.defaultChecked;
    }
    form.dispatchEvent(new Event("filters:synced"));
  }, [k, formId]);
  return null;
}
