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
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      root.style.setProperty("--kb", `${Math.round(kb)}px`);
      root.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
    };
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    return () => {
      wide.removeEventListener("change", sync);
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
    };
  }, [detailsId]);
  return null;
}

/** Closes the filter sheet (phones). */
export function SheetDone({ detailsId, label }: { detailsId: string; label: string }) {
  return (
    <button
      type="button"
      className="sheet-done"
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
