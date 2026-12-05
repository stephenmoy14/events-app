"use client";

import { useMemo, useState } from "react";
import type { AreaGroup } from "@/lib/neighborhoods";

/**
 * Where: whole regions (sides of town, or boroughs) and neighborhoods by region, with everyday
 * names; pick any number of each. A picked region covers its neighborhoods.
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

  const regionChoices = groups.filter((g) => g.side !== "Elsewhere").map((g) => g.side);
  for (const r of regions) if (!regionChoices.includes(r)) regionChoices.push(r);

  return (
    <div className="areas">
      {regionChoices.length > 1 ? (
        <div className="regions" role="group" aria-label="Whole regions">
          <p className="field-note">Pick whole areas, or open one below for single neighborhoods.</p>
          <div className="pills wrap">
            {regionChoices.map((r) => (
              <label key={r} className="pill">
                <input type="checkbox" name="region" value={r} defaultChecked={regions.includes(r)} />
                <span>{r}</span>
              </label>
            ))}
          </div>
        </div>
      ) : null}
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
            {whole ? <p className="field-note">All of {g.side} is picked. Untick it above to choose single neighborhoods.</p> : null}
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
