"use client";

import { useEffect, useState } from "react";

type L = { id: string; name: string; share_code: string; has?: boolean };

/** Inside the ⋯ menu: tick the shared lists this event should be on, or start a new one. */
export function ListPicker({ eventId, back }: { eventId: string; back: string }) {
  const [state, setState] = useState<"loading" | "signedOut" | "notReady" | "ready" | "error">("loading");
  const [lists, setLists] = useState<L[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/lists?event=${eventId}`)
      .then(async (r) => {
        const j = await r.json();
        if (!live) return;
        if (r.status === 401) return setState("signedOut");
        if (!j.ready) return setState("notReady");
        setLists(j.lists);
        setState("ready");
      })
      .catch(() => live && setState("error"));
    return () => { live = false; };
  }, [eventId]);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const r = await fetch("/api/lists", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return r.ok ? await r.json() : null;
    } finally {
      setBusy(false);
    }
  }

  async function toggle(l: L) {
    const on = !l.has;
    setLists((ls) => ls.map((x) => (x.id === l.id ? { ...x, has: on } : x)));
    const ok = await post({ action: "toggle", list_id: l.id, event_id: eventId, on });
    if (!ok) setLists((ls) => ls.map((x) => (x.id === l.id ? { ...x, has: !on } : x)));
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    const made = await post({ action: "create", name: n, event_id: eventId });
    if (made) {
      setLists((ls) => [{ id: made.id, name: made.name, share_code: made.share_code, has: true }, ...ls]);
      setName("");
    }
  }

  if (state === "loading") return <p className="lp-note">Loading your lists…</p>;
  if (state === "signedOut")
    return (
      <p className="lp-note">
        <a href={`/login?next=${encodeURIComponent(back)}`}>Sign in</a> to make lists you can share with friends.
      </p>
    );
  if (state === "notReady") return <p className="lp-note">Lists aren’t switched on yet.</p>;
  if (state === "error") return <p className="lp-note">Couldn’t load your lists. Try again.</p>;

  return (
    <div className="list-picker">
      {lists.map((l) => (
        <label key={l.id} className="lp-row">
          <input type="checkbox" checked={!!l.has} onChange={() => toggle(l)} disabled={busy} />
          <span>{l.name}</span>
          <a href={`/l/${l.share_code}`} className="lp-open" onClick={(e) => e.stopPropagation()}>Open</a>
        </label>
      ))}
      <form className="lp-new" onSubmit={create}>
        <input
          aria-label="New list name"
          placeholder={lists.length ? "New list…" : "Name a list, e.g. Weekend plans"}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" disabled={busy || !name.trim()}>Add</button>
      </form>
    </div>
  );
}
