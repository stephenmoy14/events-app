"use client";

import { useMemo, useState } from "react";
import type { AreaGroup } from "@/lib/neighborhoods";

/**
 * Where: neighborhoods by region (side of town, or borough), with everyday names; pick any
 * number. Each region has an "All of <region>" box that picks the whole region, which then
 * covers its neighborhoods.
 */
export function AreaPicker({ groups, selected, regions = [], example }: {
  groups: AreaGroup[]; selected: string[]; regions?: string[]; example?: string;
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
        return (
          <details key={g.side} className={whole ? "side whole" : "side"} open={!!q || picked > 0}>
            <summary>
              {g.side}
              {whole ? <span className="badge">All</span> : picked ? <span className="badge">{picked}</span> : null}
            </summary>
            {g.side !== "Elsewhere" ? (
              <label className="switch select-all">
                <input type="checkbox" name="region" value={g.side} defaultChecked={whole} />
                <span>All of {g.side}</span>
              </label>
            ) : null}
            <div className="pills wrap">
              {g.areas.map((a) => (
                <label key={a.name} className="pill">
                  <input type="checkbox" name="hood" value={a.name} defaultChecked={whole || selected.includes(a.name)} disabled={whole} />
                  <span>
                    {a.name}
                    {a.hint.length ? <small>{a.hint.slice(0, 2).join(", ")}</small> : null}
                  </span>
                </label>
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}
