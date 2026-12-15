"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { markFormNav } from "@/lib/form-nav";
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
      // What starts with every kind on. Turning the last one off turns them all back on.
      if (t.name === "cat") {
        const boxes = [...form.querySelectorAll<HTMLInputElement>("input[name=cat]")];
        if (!boxes.some((b) => b.checked)) boxes.forEach((b) => (b.checked = true));
      }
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
 * - every kind ticked is the same as none (all kinds), so no `cat` at all;
 * - a neighborhood inside a ticked "All of <region>" adds nothing, so it's left out.
 */
export function formQuery(form: HTMLFormElement): URLSearchParams {
  const params = new URLSearchParams();
  const cats = [...form.querySelectorAll<HTMLInputElement>("input[name=cat]")];
  const allCats = cats.length > 0 && cats.every((c) => c.checked);
  const wholeRegions = new Set(
    [...form.querySelectorAll<HTMLInputElement>("input[name=region]")].filter((r) => r.checked && r.type === "checkbox").map((r) => r.value),
  );
  for (const el of form.elements) {
    const i = el as HTMLInputElement;
    if (!i.name || i.disabled || i.value === "") continue;
    if ((i.type === "checkbox" || i.type === "radio") && !i.checked) continue;
    if (i.type === "submit" || i.type === "button") continue;
    if (i.name === "cat" && allCats) continue;
    if (i.name === "hood" && wholeRegions.has(i.closest<HTMLElement>("[data-region]")?.dataset.region ?? "")) continue;
    if (i.name === "region" && i.type === "hidden" && wholeRegions.has(i.value)) continue;
    params.append(i.name, i.value);
  }
  return params;
}
