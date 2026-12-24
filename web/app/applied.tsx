import { classicLabel } from "@/lib/cities";
import { CATEGORIES, category } from "@/lib/categories";
import { dayDate, dayFormat, PRICE_OPTIONS, TIME_OPTIONS, WHEN_OPTIONS } from "@/lib/dates";
import { type Filters, hrefWith, PAGE_SIZE } from "@/lib/events";
import { AppliedChips, type Chip } from "./applied-chips";

const shortDay = dayFormat({ month: "short", day: "numeric" });

/** What's filtered right now, as chips; × removes one. */
export function AppliedFilters({ f, day, range, children }: {
  f: Filters; day: string; range: [string, string]; children?: React.ReactNode;
}) {
  const chips: Chip[] = [];

  const when = WHEN_OPTIONS.find((w) => w.key === f.when)!.label;
  chips.push({
    key: "when",
    label:
      f.when === "custom" && f.from
        ? range[0] === range[1] ? shortDay.format(dayDate(range[0])) : `${shortDay.format(dayDate(range[0]))} – ${shortDay.format(dayDate(range[1]))}`
        : when,
  });
  // Most kinds on: name the ones that are off instead ("No sports"); × turns that kind back on.
  if (f.categories.length > CATEGORIES.length / 2) {
    for (const c of CATEGORIES.filter((c) => !f.categories.includes(c.key))) {
      chips.push({ key: `nc-${c.key}`, label: `No ${c.label.toLowerCase()}`, add: [["cat", c.key]] });
    }
  } else {
    for (const c of f.categories) {
      chips.push({ key: `c-${c}`, label: category(c).label, drop: [["cat", c]] });
    }
  }
  if (f.classics) chips.push({ key: "cl", label: `${classicLabel(f.city)}s only`, drop: [["cl"]] });
  if (f.price !== "any") {
    chips.push({ key: "price", label: PRICE_OPTIONS.find((p) => p.key === f.price)!.label, drop: [["price"]] });
  }
  if (f.times.length) {
    const names = TIME_OPTIONS.filter((t) => f.times.includes(t.key)).map((t) => t.label.toLowerCase());
    const label = names.join(" + ");
    chips.push({
      key: "time",
      label: `${label[0].toUpperCase()}${label.slice(1)}${f.weekendAny ? ", weekdays only" : ""}`,
      drop: [["time"], ["wkend"]],
    });
  }
  for (const r of f.regions) {
    chips.push({ key: `r-${r}`, label: `All of ${r}`, drop: [["region", r]] });
  }
  for (const h of f.neighborhoods) {
    chips.push({ key: `h-${h}`, label: h, drop: [["hood", h]] });
  }
  if (f.q) chips.push({ key: "q", label: `“${f.q}”`, drop: [["q"]] });

  return (
    <AppliedChips chips={chips} base={hrefWith(f, { day, limit: PAGE_SIZE })}>
      {children}
    </AppliedChips>
  );
}
