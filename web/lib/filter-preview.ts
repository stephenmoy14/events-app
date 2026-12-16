/**
 * Instant filtering. Changing a filter asks the server for the new list, which takes a moment.
 * Meanwhile, events already on the page that the new filters rule out are hidden right away
 * (categories, price, time of day). When the new list arrives it replaces everything, and
 * anything hidden here is shown again. Events the new filters add appear when the list arrives.
 */
import { TIME_OPTIONS } from "./dates";

const HIDDEN = "data-prehide";

export function previewFilters(form: HTMLFormElement) {
  const data = new FormData(form);
  const cats = data.getAll("cat").map(String);
  const price = String(data.get("price") ?? "any");
  const times = data.getAll("time").map(String);
  const weekendAny = data.get("wkend") === "1";
  const classicsOnly = data.get("cl") === "1";
  const hours = new Set<number>(TIME_OPTIONS.filter((o) => times.includes(o.key)).flatMap((o) => [...o.hours]));

  document.querySelectorAll<HTMLElement>(".line-area li.event[data-cat]").forEach((li) => {
    const d = li.dataset;
    let ok = !cats.length || cats.includes(d.cat ?? "other");
    if (ok && classicsOnly) ok = !!li.querySelector(".classic-badge");
    if (ok && price !== "any") {
      ok = d.free === "1" || (price !== "free" && d.pmin != null && Number(d.pmin) < Number(price));
    }
    if (ok && times.length && d.hour != null) {
      const dow = Number(d.dow);
      ok = (weekendAny && (dow === 0 || dow === 6)) || hours.has(Number(d.hour));
    }
    li.toggleAttribute(HIDDEN, !ok);
  });
}

/** The new list is here: nothing stays hidden by the preview. */
export function clearPreview() {
  document.querySelectorAll(`[${HIDDEN}]`).forEach((el) => el.removeAttribute(HIDDEN));
}
