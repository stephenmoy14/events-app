"use client";

import { useEffect } from "react";

/** On wide screens the filters sit open in the sidebar; on phones they start folded. */
export function OpenOnWide({ detailsId }: { detailsId: string }) {
  useEffect(() => {
    const el = document.getElementById(detailsId) as HTMLDetailsElement | null;
    if (!el) return;
    const wide = window.matchMedia("(min-width: 960px)");
    const sync = () => {
      if (wide.matches) el.open = true;
    };
    sync();
    wide.addEventListener("change", sync);

    // Phones: keep the open sheet above the on-screen keyboard, so typing in "Find a
    // neighborhood" doesn't push the sheet's header (and the Where heading) off the top.
    const vv = window.visualViewport;
    const root = document.documentElement;
    const fit = () => {
      if (!vv) return;
      // Only while typing: otherwise toolbars and zoom can look like a keyboard and lift the
      // sheet off the bottom, where its buttons stop lining up with taps.
      const typing = document.activeElement instanceof HTMLInputElement && /^(search|text)$/.test(document.activeElement.type);
      const kb = typing ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      root.style.setProperty("--kb", `${Math.round(kb)}px`);
      root.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
    };
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    document.addEventListener("focusin", fit);
    document.addEventListener("focusout", fit);
    return () => {
      document.removeEventListener("focusin", fit);
      document.removeEventListener("focusout", fit);
      wide.removeEventListener("change", sync);
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
    };
  }, [detailsId]);
  return null;
}

/** Closes the filter sheet (phones). */
export function SheetDone({ detailsId, label, className = "sheet-done" }: { detailsId: string; label: string; className?: string }) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        const el = document.getElementById(detailsId) as HTMLDetailsElement | null;
        if (el) el.open = false;
        document.getElementById("events")?.scrollIntoView({ block: "start" });
      }}
    >
      {label}
    </button>
  );
}
