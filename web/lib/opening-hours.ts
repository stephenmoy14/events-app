/**
 * Reads OpenStreetMap opening hours ("Mo-Fr 11:00-22:00; Sa,Su 10:00-23:00; PH off") well
 * enough to answer one question: is this place open at a given time? Covers the common forms:
 * day lists and ranges, several time ranges, "off"/"closed", "24/7", and hours past midnight
 * (18:00-02:00). Anything else (month or date rules, sunrise, comments) gives null, "don't
 * know", and the place is kept.
 */

const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
type Span = [number, number]; // minutes from that day's midnight; the end can pass 1440

/** For each weekday (0 = Sunday), its open spans; null when the hours can't be read. */
export function weekSchedule(oh: string): Span[][] | null {
  const text = oh.trim();
  if (!text) return null;
  if (text === "24/7") return DAYS.map(() => [[0, 1440]]);
  const week: Span[][] = DAYS.map(() => []);
  for (const raw of text.split(/;|\|\|/)) {
    const rule = raw.trim();
    if (!rule) continue;
    const m = rule.match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?(?:\[[^\]]*\])?\s*,?\s*)+)?\s*(.*)$/);
    if (!m) return null;
    const daysPart = (m[1] ?? "").trim();
    const rest = m[2].trim();
    let days: number[];
    if (!daysPart) days = [0, 1, 2, 3, 4, 5, 6];
    else {
      days = [];
      for (const tok of daysPart.split(",").map((t) => t.trim()).filter(Boolean)) {
        if (/^(PH|SH)/.test(tok)) continue;              // holidays: ignore
        if (tok.includes("[")) return null;               // "Su[1]" and the like
        const [a, b] = tok.split("-");
        const i = DAYS.indexOf(a), j = b ? DAYS.indexOf(b) : i;
        if (i < 0 || j < 0) return null;
        for (let d = i; ; d = (d + 1) % 7) { days.push(d); if (d === j) break; }
      }
      if (!days.length) continue;                         // a holiday-only rule
    }
    let spans: Span[];
    if (/^(off|closed)$/i.test(rest)) spans = [];
    else if (rest === "24/7" || rest === "00:00-24:00") spans = [[0, 1440]];
    else {
      spans = [];
      for (const part of rest.split(",").map((t) => t.trim()).filter(Boolean)) {
        const t = part.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/);
        const open = part.match(/^(\d{1,2}):(\d{2})\+$/);
        if (t) {
          const s = Number(t[1]) * 60 + Number(t[2]);
          let e = Number(t[3]) * 60 + Number(t[4]);
          if (e <= s) e += 1440;                          // past midnight
          spans.push([s, e]);
        } else if (open) {
          spans.push([Number(open[1]) * 60 + Number(open[2]), 1440]);
        } else return null;                               // sunrise, comments, months…
      }
    }
    for (const d of days) week[d] = spans;                // later rules win for their days
  }
  return week;
}

/** Open at `minutes` past midnight on weekday `dow` (0 = Sunday)? null = don't know. */
export function isOpenAt(oh: string | null | undefined, dow: number, minutes: number): boolean | null {
  if (!oh) return null;
  const week = weekSchedule(oh);
  if (!week) return null;
  if (week[dow].some(([s, e]) => minutes >= s && minutes < e)) return true;
  const prev = week[(dow + 6) % 7];
  return prev.some(([, e]) => e > 1440 && minutes + 1440 < e);
}
