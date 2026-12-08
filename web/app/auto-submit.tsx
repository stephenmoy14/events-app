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
      const params = new URLSearchParams();
      for (const [k, v] of new FormData(form)) if (typeof v === "string" && v !== "") params.append(k, v);
      const base = form.getAttribute("action") || "/";
      markFormNav(`${base}?${params}`);
      startTransition(() => router.push(`${base}?${params}`, { scroll: false }));
    };
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.type === "search" || t.type === "text") return; // search waits for Enter
      // A new date range starts at its first day.
      if (t.name === "when") form.querySelectorAll<HTMLInputElement>("input[data-range]").forEach((i) => (i.disabled = true));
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
      const a = (e.target as Element).closest?.("a[href^='/?']");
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
