"use client";

import { useEffect, useRef } from "react";

/**
 * The "All" box at the top of a multi-choice list (What, Time of day), like "All of West Side"
 * in Where. Ticked: every item in the list is ticked. A dash: some are. Tapping it ticks or
 * clears the whole list (AutoSubmit does the ticking, so it's one request).
 * It has no name, so the form never sends it.
 */
export function AllBox({ forName, label, all }: { forName: string; label: React.ReactNode; all: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const box = ref.current;
    const form = box?.form;
    if (!box || !form) return;
    const sync = (e?: Event) => {
      if (e?.target === box) return; // the box itself was tapped: AutoSubmit ticks the list to match
      const items = [...form.querySelectorAll<HTMLInputElement>(`input[name="${forName}"]`)];
      const on = items.filter((i) => i.checked).length;
      box.checked = items.length > 0 && on === items.length;
      box.indeterminate = on > 0 && on < items.length;
    };
    sync();
    const resync = () => sync();
    form.addEventListener("change", sync);
    form.addEventListener("filters:synced", resync);
    return () => {
      form.removeEventListener("change", sync);
      form.removeEventListener("filters:synced", resync);
    };
  }, [forName]);
  return (
    <label className="check-row all-row">
      <input ref={ref} type="checkbox" data-all-for={forName} defaultChecked={all} />
      <span>{label}</span>
    </label>
  );
}
