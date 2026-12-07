"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AreaGroup } from "@/lib/neighborhoods";

/**
 * Where: neighborhoods by region (side of town, or borough), with everyday names; pick any
 * number. Each region has an "All of <region>" box: it ticks or clears every neighborhood in
 * the region, shows a dash when only some are ticked, and ticks itself when all of them are.
 * When it's ticked the URL carries the region (region=North Side) instead of each neighborhood.
 * Neighborhoods are a checkbox list, one per row with their event count, so long New York names
 * ("Upper East Side-Lenox Hill-Roosevelt Island") wrap inside the column instead of running out of it.
 */
export function AreaPicker({ groups, selected, regions = [], example, counts = {} }: {
  groups: AreaGroup[]; selected: string[]; regions?: string[]; example?: string; counts?: Record<string, number>;
}) {
  const [find, setFind] = useState("");
  const q = find.trim().toLowerCase();
  const shown = useMemo(
    () =>
      groups
        .map((g) => ({
          ...g,
          areas: q
            ? g.areas.filter((a) => a.name.toLowerCase().includes(q) || a.aka.some((x) => x.toLowerCase().includes(q)))
            : g.areas,
        }))
        .filter((g) => g.areas.length),
    [groups, q],
  );

  // A picked region whose section isn't showing (no match for the find box) stays picked.
  const hiddenRegions = regions.filter((r) => !shown.some((g) => g.side === r));

  return (
    <div className="areas">
      {hiddenRegions.map((r) => <input key={r} type="hidden" name="region" value={r} />)}
      <label htmlFor="area-find" className="visually-hidden">Find a neighborhood</label>
      <input
        id="area-find"
        type="search"
        className="area-find"
        placeholder={example ? `Find a neighborhood, e.g. ${example}` : "Find a neighborhood"}
        value={find}
        onChange={(e) => setFind(e.target.value)}
        autoComplete="off"
      />
      {shown.length === 0 ? <p className="field-note">No neighborhood by that name has events right now.</p> : null}
      {shown.map((g) => {
        const whole = regions.includes(g.side);
        const picked = g.areas.filter((a) => selected.includes(a.name)).length;
        return <Side key={g.side} group={g} whole={whole} picked={picked} selected={selected} open={picked > 0} searching={!!q} counts={counts} />;
      })}
    </div>
  );
}

function Side({ group: g, whole, picked, selected, open, searching, counts }: {
  group: AreaGroup; whole: boolean; picked: number; selected: string[]; open: boolean; searching: boolean;
  counts: Record<string, number>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const all = useRef<HTMLInputElement>(null);
  const [badge, setBadge] = useState<string | null>(whole ? "All" : picked ? String(picked) : null);
  // Open or closed is decided once; after that it's the visitor's. (Ticking "All of" used to close
  // the section: the region replaced its neighborhoods in the URL, so the count went to zero.)
  const [startOpen] = useState(open || whole);

  // Keep the "All of" box in step with the neighborhoods: ticked when all are, a dash when some are.
  const sync = () => {
    const hoods = [...(box.current?.querySelectorAll<HTMLInputElement>("input[name=hood]") ?? [])];
    const on = hoods.filter((h) => h.checked).length;
    if (all.current) {
      all.current.checked = hoods.length > 0 && on === hoods.length;
      all.current.indeterminate = on > 0 && on < hoods.length;
    }
    setBadge(all.current?.checked ? "All" : on ? String(on) : null);
  };
  useEffect(sync, [g.areas.length]);

  const onAll = (checked: boolean) => {
    box.current?.querySelectorAll<HTMLInputElement>("input[name=hood]").forEach((h) => (h.checked = checked));
    sync();
  };

  return (
    <details className="side" open={startOpen || searching}>
      <summary>
        {g.side}
        {badge ? <span className="badge">{badge}</span> : null}
      </summary>
      {g.side !== "Elsewhere" ? (
        <label className="switch select-all">
          <input ref={all} type="checkbox" name="region" value={g.side} defaultChecked={whole}
            onChange={(e) => onAll(e.currentTarget.checked)} />
          <span>All of {g.side}</span>
        </label>
      ) : null}
      <div className="area-list" ref={box} onChange={sync}>
        {g.areas.map((a) => (
          <label key={a.name} className="area-row">
            <input type="checkbox" name="hood" value={a.name} defaultChecked={whole || selected.includes(a.name)} />
            <span className="area-name">
              {a.name}
              {a.hint.length ? <small>{a.hint.slice(0, 2).join(", ")}</small> : null}
            </span>
            {counts[a.name] ? (
              <span className="area-count" aria-label={`${counts[a.name]} events`}>{counts[a.name]}</span>
            ) : null}
          </label>
        ))}
      </div>
    </details>
  );
}
