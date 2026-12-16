"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AreaGroup } from "@/lib/neighborhoods";
import { REGION_MAPS } from "@/lib/region-maps";

type Fill = "all" | "some" | "none";

/**
 * Where: neighborhoods by region (side of town, or borough), with everyday names; pick any
 * number. Each region has an "All of <region>" box: it ticks or clears every neighborhood in
 * the region, shows a dash when only some are ticked, and ticks itself when all of them are.
 * When it's ticked the URL carries the region (region=North Side) instead of each neighborhood.
 * Neighborhoods are a checkbox list, one per row with their event count, so long New York names
 * ("Upper East Side-Lenox Hill-Roosevelt Island") wrap inside the column instead of running out of it.
 */
export function AreaPicker({ groups, selected, regions = [], counts = {}, city }: {
  groups: AreaGroup[]; selected: string[]; regions?: string[]; counts?: Record<string, number>; city: string;
}) {
  const [find, setFind] = useState("");
  const wrap = useRef<HTMLDivElement>(null);
  const map = REGION_MAPS[city];
  const tone = (side: string) => map?.regions.findIndex((r) => r.region === side) ?? -1;
  const [fills, setFills] = useState<Record<string, Fill>>(() =>
    Object.fromEntries(groups.map((g) => [g.side, regions.includes(g.side) ? "all" : g.areas.some((a) => selected.includes(a.name)) ? "some" : "none"])),
  );
  // Read what's ticked straight from the boxes, so the map always matches the list below it.
  const readFills = () => {
    const out: Record<string, Fill> = {};
    wrap.current?.querySelectorAll<HTMLElement>("[data-region]").forEach((side) => {
      const all = side.querySelector<HTMLInputElement>("input[name=region]");
      const hoods = [...side.querySelectorAll<HTMLInputElement>("input[name=hood]")];
      const on = hoods.filter((h) => h.checked).length;
      out[side.dataset.region!] = all?.checked || (hoods.length > 0 && on === hoods.length) ? "all" : on ? "some" : "none";
    });
    setFills((f) => ({ ...f, ...out }));
  };
  useEffect(() => {
    const form = wrap.current?.closest("form");
    const onSynced = () => readFills();
    form?.addEventListener("filters:synced", onSynced);
    return () => form?.removeEventListener("filters:synced", onSynced);
  });
  const tapRegion = (region: string) => {
    const box = wrap.current?.querySelector<HTMLInputElement>(`[data-region="${CSS.escape(region)}"] input[name=region]`);
    box?.click(); // the same as ticking "All of …": the list and the results follow
  };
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
    <div className="areas" ref={wrap} onChange={() => requestAnimationFrame(readFills)}>
      {map && !q ? <RegionMapView map={map} fills={fills} onTap={tapRegion} /> : null}
      {hiddenRegions.map((r) => <input key={r} type="hidden" name="region" value={r} />)}
      <label htmlFor="area-find" className="visually-hidden">Find a neighborhood</label>
      <input
        id="area-find"
        type="search"
        className="area-find"
        placeholder="Find a neighborhood"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        onFocus={(e) => {
          // Phones: once the keyboard is up, bring "Where" back to the top of the sheet, under its header.
          const field = e.currentTarget.closest("fieldset");
          setTimeout(() => field?.scrollIntoView({ block: "start", behavior: "smooth" }), 350);
        }}
        autoComplete="off"
      />
      {shown.length === 0 ? <p className="field-note">No neighborhood by that name has events right now.</p> : null}
      {shown.map((g) => {
        const whole = regions.includes(g.side);
        const picked = g.areas.filter((a) => selected.includes(a.name)).length;
        return <Side key={g.side} group={g} whole={whole} picked={picked} selected={selected} open={picked > 0} searching={!!q} counts={counts} tone={tone(g.side)} />;
      })}
    </div>
  );
}

function Side({ group: g, whole, picked, selected, open, searching, counts, tone }: {
  group: AreaGroup; whole: boolean; picked: number; selected: string[]; open: boolean; searching: boolean;
  counts: Record<string, number>; tone: number;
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
  // The filters changed from outside the form (a chip, the back button): catch up.
  useEffect(() => {
    const form = box.current?.closest("form");
    form?.addEventListener("filters:synced", sync);
    return () => form?.removeEventListener("filters:synced", sync);
  });

  const onAll = (checked: boolean) => {
    box.current?.querySelectorAll<HTMLInputElement>("input[name=hood]").forEach((h) => (h.checked = checked));
    sync();
  };

  return (
    <details className="side" open={startOpen || searching} data-region={g.side} data-tone={tone >= 0 ? tone : undefined}>
      <summary>
        <i className="swatch" aria-hidden="true" />
        <span className="side-name">{g.side}</span>
        <small className="side-n">{g.areas.length} {g.areas.length === 1 ? "area" : "areas"}</small>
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

/**
 * A small map of the regions (sides of town, or boroughs). Tap one to pick all of it, or tap it
 * again to clear it. Filled: all of it is picked; striped: some neighborhoods in it are.
 */
function RegionMapView({ map, fills, onTap }: {
  map: (typeof REGION_MAPS)[string]; fills: Record<string, Fill>; onTap: (region: string) => void;
}) {
  return (
    <svg className="region-map" viewBox={`-4 -4 ${map.width + 8} ${map.height + 8}`} role="group" aria-label="Map of areas: tap one to pick all of it">
      <defs>
        <pattern id="some-stripes" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="5" height="5" className="stripe-bg" />
          <rect width="2.2" height="5" className="stripe" />
        </pattern>
      </defs>
      {map.regions.map((r, i) => (
        <path key={r.region} d={r.d} data-tone={i} className={`region ${fills[r.region] ?? "none"}`}
          role="checkbox" aria-checked={fills[r.region] === "all" ? true : fills[r.region] === "some" ? "mixed" : false}
          aria-label={r.region} tabIndex={0}
          onClick={() => onTap(r.region)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onTap(r.region); } }} />
      ))}
      {map.regions.map((r) => (
        <text key={r.region} x={r.x} y={r.y} className={`region-label ${fills[r.region] ?? "none"}`} aria-hidden="true">
          {r.region.replace(/ Side$/, "")}
        </text>
      ))}
    </svg>
  );
}
