"use client";

import { useEffect, useRef, useState } from "react";
import { ListPicker } from "./list-picker";

/** Small line icons for the menu (inline, no icon library). */
function Icon({ d }: { d: string }) {
  return (
    <svg className="mi-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
const ICON = {
  share: "M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6",
  check: "M5 12l5 5 9-10",
  group: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M17 8v6M14 11h6",
  google: "M4 5h16v15H4zM4 10h16M9 3v4M15 3v4M12 13v5M9.5 15.5h5",
  calendar: "M4 5h16v15H4zM4 10h16M9 3v4M15 3v4M12 13v5M9.5 15.5L12 18l2.5-2.5",
  open: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
};

/** The ⋯ menu on an event: share, add to calendar, open on the source site. */
export function EventMenu({ id, title, googleUrl, sourceUrl, sourceName }: {
  id: string; title: string; googleUrl: string; sourceUrl: string; sourceName: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [copied, setCopied] = useState(false);
  const [picking, setPicking] = useState(false);

  // Close when tapping elsewhere.
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) {
        ref.current.open = false;
        setPicking(false);
      }
    };
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, []);

  async function share() {
    const url = `${window.location.origin}/e/${id}`;
    try {
      if (navigator.share) await navigator.share({ title, text: title, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // share sheet dismissed
    }
  }

  return (
    <details className="ev-menu" ref={ref}>
      <summary aria-label={`More for ${title}`}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="4" cy="10" r="1.8" fill="currentColor" />
          <circle cx="10" cy="10" r="1.8" fill="currentColor" />
          <circle cx="16" cy="10" r="1.8" fill="currentColor" />
        </svg>
      </summary>
      <div className="ev-menu-list" role="menu">
        <button type="button" role="menuitem" onClick={share}><Icon d={copied ? ICON.check : ICON.share} />{copied ? "Link copied" : "Share"}</button>
        <button type="button" role="menuitem" aria-expanded={picking} onClick={() => setPicking((p) => !p)}>
          <Icon d={ICON.group} />Add to a shared list…
        </button>
        {picking ? <ListPicker eventId={id} back={typeof window === "undefined" ? "/" : window.location.pathname + window.location.search} /> : null}
        <a role="menuitem" href={googleUrl} target="_blank" rel="noopener noreferrer"><Icon d={ICON.google} />Add to Google Calendar</a>
        <a role="menuitem" href={`/api/ics/${id}`}><Icon d={ICON.calendar} />Add to Apple / Outlook calendar</a>
        <a role="menuitem" href={sourceUrl} target="_blank" rel="noopener noreferrer"><Icon d={ICON.open} />Open on {sourceName}</a>
      </div>
    </details>
  );
}
