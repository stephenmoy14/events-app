import { StayLink } from "./stay-link";
import { AllBox } from "./all-box";
import { classicLabel } from "@/lib/cities";
import { CATEGORIES } from "@/lib/categories";
import { PRICE_OPTIONS, TIME_OPTIONS, WHEN_OPTIONS } from "@/lib/dates";
import { type Filters, hrefWith, type NeighborhoodCount, PAGE_SIZE } from "@/lib/events";
import { groupAreas } from "@/lib/neighborhoods";
import { AreaPicker } from "./area-picker";
import { AutoSubmit } from "./auto-submit";
import { SearchBox } from "./search-box";
import { Stable } from "./stable";
import { OpenOnWide, SheetDone } from "./open-on-wide";

/** How many filters beyond "When" are on (for the Filters button badge). */
export function activeCount(f: Filters): number {
  return (f.categories.length ? 1 : 0) + (f.classics ? 1 : 0) + (f.price !== "any" ? 1 : 0) + (f.times.length ? 1 : 0) + f.neighborhoods.length + f.regions.length;
}

/**
 * The filter form. On phones: a search row with a Filters button that opens a sheet.
 * On wide screens the sheet is simply the sidebar. Works without JavaScript (plain GET form).
 */
export function FilterForm({ filters, day, neighborhoods, calendar, total }: {
  filters: Filters; day: string; neighborhoods: NeighborhoodCount[]; calendar: React.ReactNode; total: number;
}) {
  const n = activeCount(filters);
  // Remount the inputs when the filters change from outside the form (so they show the new
  // state); changes made in the form keep them, and the sheet's scroll, as they are.
  const k = hrefWith(filters, { day });
  return (
    <form id="filters" className="filters" method="get" action={`/${filters.city}`} aria-label="Filter events">
      <div hidden>
      <Stable k={k}>
      {/* Keep the chosen day and custom dates when other filters change; dropped when "When" changes. */}
      <input type="hidden" name="day" value={day} data-range />
      {filters.when === "custom" && filters.from ? <input type="hidden" name="from" value={filters.from} data-range /> : null}
      {filters.when === "custom" && filters.to ? <input type="hidden" name="to" value={filters.to} data-range /> : null}
      {filters.when === "custom" && filters.pick ? <input type="hidden" name="pick" value="1" data-range /> : null}
      </Stable>
      </div>

      <div className="toolbar">
        <Stable k={k}>
        <div className="search">
          <SearchBox defaultValue={filters.q} />
          <button type="submit">Search</button>
        </div>
        </Stable>
      </div>

      <details className="sheet" id="filter-sheet">
        <summary className="sheet-toggle">
          Filters{n ? <span className="badge">{n}</span> : null}
        </summary>
        <div className="sheet-backdrop" aria-hidden="true" />
        <div className="sheet-body" role="group" aria-label="Filters">
          {/* The header and the Show button sit outside <Stable>, so a redraw of the choices can
              never swallow a tap on them. */}
          <div className="sheet-head">
            <h2>Filters</h2>
            <SheetDone detailsId="filter-sheet" label="Close" className="sheet-close" />
          </div>
          <Stable k={k}>

          <fieldset className="section when">
            <legend>When</legend>
            <div className="radio-list">
              {WHEN_OPTIONS.map((w) => (
                <label key={w.key} className="radio-row">
                  <input type="radio" name="when" value={w.key} defaultChecked={filters.when === w.key} />
                  <span>{w.label}</span>
                </label>
              ))}
            </div>
            {/* Drawn all the time and shown the moment Custom is tapped (CSS), so it never waits for the server. */}
            <div className="cal-wrap">{calendar}</div>
          </fieldset>

          <fieldset className="section cats">
            <legend>What</legend>
            <label className="switch classics-switch">
              <input type="checkbox" name="cl" value="1" defaultChecked={filters.classics} />
              <span>
                {classicLabel(filters.city).replace(/^./, (c) => c.toUpperCase())}s only
                <small className="switch-hint">Events at the places on the Classics list (the ★ ones)</small>
              </span>
            </label>
            <div className="checklist">
              <AllBox forName="cat" label="All kinds" all={!filters.categories.length} />
              {CATEGORIES.map((c) => (
                <label key={c.key} className="check-row">
                  <input type="checkbox" name="cat" value={c.key} defaultChecked={!filters.categories.length || filters.categories.includes(c.key)} />
                  <span>
                    <i className="dot" style={{ background: c.color }} aria-hidden="true" />
                    {c.label}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="section">
            <legend>Price</legend>
            <div className="radio-list">
              {PRICE_OPTIONS.map((p) => (
                <label key={p.key} className="radio-row">
                  <input type="radio" name="price" value={p.key} defaultChecked={filters.price === p.key} />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            {filters.price !== "any" && filters.price !== "free" ? (
              <p className="field-note">Events without a listed price are left out.</p>
            ) : null}
          </fieldset>

          <fieldset className="section">
            <legend>Time of day</legend>
            <StayLink
              className="quick-pick"
              href={hrefWith(filters, { times: ["evening", "night"], weekendAny: true, day, limit: PAGE_SIZE })}
            >
              After work: weekday evenings, weekends any time
            </StayLink>
            <div className="checklist">
              <AllBox forName="time" label="Any time" all={!filters.times.length} />
              {TIME_OPTIONS.map((t) => (
                <label key={t.key} className="check-row">
                  <input type="checkbox" name="time" value={t.key} defaultChecked={!filters.times.length || filters.times.includes(t.key)} />
                  <span>
                    {t.label} <small>{t.hint}</small>
                  </span>
                </label>
              ))}
            </div>
            <label className="switch">
              <input type="checkbox" name="wkend" value="1" defaultChecked={filters.weekendAny} />
              <span>Weekends: any time</span>
            </label>
          </fieldset>

          {neighborhoods.length > 0 && (
            <fieldset className="section hood-field">
              <legend>Where</legend>
              <AreaPicker groups={groupAreas(neighborhoods.map((n) => n.name), filters.city)} counts={Object.fromEntries(neighborhoods.map((n) => [n.name, n.events]))} selected={filters.neighborhoods} regions={filters.regions} city={filters.city} />
            </fieldset>
          )}
          </Stable>
          <div className="sheet-foot">
            <SheetDone detailsId="filter-sheet" label={`Show ${total.toLocaleString("en-US")} ${total === 1 ? "event" : "events"}`} />
          </div>
        </div>
        <OpenOnWide detailsId="filter-sheet" />
      </details>

      <AutoSubmit formId="filters" />
    </form>
  );
}
