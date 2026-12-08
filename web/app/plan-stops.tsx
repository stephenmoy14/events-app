import Link from "next/link";
import { Icon, ICON } from "./icons";
import { miles } from "@/lib/classics";
import { directionsUrl, legText, type Mode, MODE_LABEL, type Stop } from "@/lib/night";

const SLOT_TITLE = { event: "Event", eat: "Eat", do: "Do" } as const;

/** Map pin id for a chosen stop (matches the suggestion rows). */
export const pinOf = (st: Stop) => (st.kind === "event" ? `e:${st.key}` : st.key);

/** The chosen stops in order, with the walk between each and directions links. */
export function PlanStops({ stops, mode }: { stops: Stop[]; mode: Mode }) {
  const all = directionsUrl(stops[0], stops[stops.length - 1], mode === "driving" ? "driving" : "walking", stops.slice(1, -1));
  return (
    <>
      <ol className="plan-stops">
        {stops.map((st, i) => {
          const next = stops[i + 1];
          const mi = next ? miles(st.lat, st.lon, next.lat, next.lon) : 0;
          return (
            <li key={st.key} className={`plan-stop stop-${st.kind}`} data-pin={pinOf(st)}>
              <span className={`pin pin-${st.kind} chosen`} aria-hidden="true"><b>{i + 1}</b></span>
              <div>
                <p className="ps-kind">{SLOT_TITLE[st.kind]}{st.when ? ` · ${st.when}` : ""}</p>
                {st.internal
                  ? <Link href={st.href} className="eat-name">{st.name}</Link>
                  : <a href={st.href} className="eat-name" target="_blank" rel="noopener">{st.name}</a>}
                <p className="eat-detail">{st.detail}</p>
              </div>
              {next ? (
                <p className="leg">
                  <span>{legText(mi)} to stop {i + 2}</span>
                  <a href={directionsUrl(st, next, "walking")} target="_blank" rel="noopener" data-track="dir_walking"><Icon d={ICON.walk} size={16} />{MODE_LABEL.walking}</a>
                  <a href={directionsUrl(st, next, mode)} target="_blank" rel="noopener" data-track={`dir_${mode}`}><Icon d={mode === "driving" ? ICON.drive : ICON.transit} size={16} />{MODE_LABEL[mode]}</a>
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      <p className="field-note">
        <a href={all} target="_blank" rel="noopener" data-track="dir_all"><Icon d={ICON.route} size={16} />Directions for the whole night</a> (Google Maps). Walking times are estimates.
      </p>
    </>
  );
}
