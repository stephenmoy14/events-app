"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { markFormNav, noteEdit } from "@/lib/form-nav";
import { clearPreview, previewFilters } from "@/lib/filter-preview";

/**
 * Re-runs the filter form as soon as a choice changes, without a full page load, so the page
 * keeps its scroll position. Without JavaScript the form still submits normally.
 */
export function AutoSubmit({ formId }: { formId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    document.documentElement.toggleAttribute("data-loading", pending);
    if (!pending) clearPreview();
  }, [pending]);

  useEffect(() => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    if (!form) return;
    // Checkbox clicks wait a moment so a burst of quick clicks becomes one request.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = () => {
      clearTimeout(timer);
      const params = formQuery(form);
      const base = form.getAttribute("action") || "/";
      markFormNav(`${base}?${params}`);
      startTransition(() => router.push(`${base}?${params}`, { scroll: false }));
    };
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.type === "search" || t.type === "text") return; // search waits for Enter
      // A new date range starts at its first day.
      if (t.name === "when") form.querySelectorAll<HTMLInputElement>("input[data-range]").forEach((i) => (i.disabled = true));
      // An "All" box (What, Time of day) ticks or clears its whole list.
      const allFor = t.dataset.allFor;
      if (allFor) form.querySelectorAll<HTMLInputElement>(`input[name="${allFor}"]`).forEach((b) => (b.checked = t.checked));
      noteEdit();
      previewFilters(form);
      if (t.type === "checkbox") {
        clearTimeout(timer);
        timer = setTimeout(go, 350);
        document.documentElement.setAttribute("data-loading", "");
      } else go();
    };
    const onSubmit = (e: SubmitEvent) => {
      e.preventDefault();
      go();
    };
    // Links inside the form (calendar days, shortcuts, "After work") count as the form too.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a[href*='?']");
      if (a) markFormNav(a.getAttribute("href") ?? "");
    };
    form.addEventListener("change", onChange);
    form.addEventListener("submit", onSubmit);
    form.addEventListener("click", onClick, true);
    return () => {
      clearTimeout(timer);
      form.removeEventListener("click", onClick, true);
      form.removeEventListener("change", onChange);
      form.removeEventListener("submit", onSubmit);
    };
  }, [formId, router]);
  return null;
}

/**
 * The form as a query string, the way the page would write it back, so the page that comes back
 * matches what the form asked for and the sheet isn't redrawn (see lib/form-nav):
 * - every kind (or every time of day) ticked is the same as none, so no `cat` (`time`) at all;
 * - a neighborhood inside a ticked "All of <region>" adds nothing, so it's left out.
 */
export function formQuery(form: HTMLFormElement): URLSearchParams {
  const params = new URLSearchParams();
  // A whole list ticked (every kind, every time of day) is the same as no filter at all.
  const whole = (name: string) => {
    const items = [...form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)];
    return items.length > 0 && items.every((c) => c.checked);
  };
  const allCats = whole("cat");
  const allTimes = whole("time");
  const wholeRegions = new Set(
    [...form.querySelectorAll<HTMLInputElement>("input[name=region]")].filter((r) => r.checked && r.type === "checkbox").map((r) => r.value),
  );
  for (const el of form.elements) {
    const i = el as HTMLInputElement;
    if (!i.name || i.disabled || i.value === "") continue;
    if ((i.type === "checkbox" || i.type === "radio") && !i.checked) continue;
    if (i.type === "submit" || i.type === "button") continue;
    if (i.name === "cat" && allCats) continue;
    if (i.name === "time" && allTimes) continue;
    if (i.name === "hood" && wholeRegions.has(i.closest<HTMLElement>("[data-region]")?.dataset.region ?? "")) continue;
    if (i.name === "region" && i.type === "hidden" && wholeRegions.has(i.value)) continue;
    params.append(i.name, i.value);
  }
  return params;
}
