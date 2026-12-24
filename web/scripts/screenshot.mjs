// Screenshots of the running site for review in CI: node scripts/screenshot.mjs [outDir]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const out = process.argv[2] ?? "shots";
mkdirSync(out, { recursive: true });

const desktop = { width: 1280, height: 1000 };
const phone = { width: 390, height: 844 };
const laptop = { width: 1000, height: 760 };
// [name, viewport, path, fullPage, before-screenshot action]
const openSheet = async (p) => { await p.click(".sheet-toggle"); await p.waitForTimeout(150); };
const shots = [
  ["desktop-week", desktop, "/chicago?when=week", false],
  ["desktop-filtered", desktop, "/chicago?when=week&cat=music&cat=comedy&price=20&time=evening&time=night&wkend=1", false],
  ["mobile-week", phone, "/chicago?when=week", false],
  ["mobile-scrolled", phone, "/chicago?when=week", false, async (p) => p.evaluate(() => window.scrollTo(0, 700))],
  ["mobile-filtered", phone, "/chicago?when=week&cat=music&price=20&time=evening&wkend=1", false],
  ["mobile-sheet", phone, "/chicago?when=week&cat=music", false, openSheet],
  ["mobile-sheet-lower", phone, "/chicago?when=week&cat=music", false, async (p) => { await openSheet(p); await p.evaluate(() => document.querySelector(".sheet-body").scrollTo(0, 700)); }],
  // Where: whole regions picked (North Side + Downtown) next to a single neighborhood.
  ["mobile-where-regions", phone, "/chicago?when=month&region=North+Side&region=Downtown&hood=Lower+West+Side", false, async (p) => {
    await openSheet(p);
    await p.evaluate(() => { document.querySelectorAll(".side").forEach((d) => (d.open = true)); document.querySelector(".hood-field").scrollIntoView({ block: "start" }); });
  }],
  // Untick one neighborhood in a whole region: the "All of" box shows a dash, the rest stay ticked.
  ["mobile-where-partial", phone, "/chicago?when=month&region=North+Side", false, async (p) => {
    await openSheet(p);
    await p.evaluate(() => { document.querySelectorAll(".side").forEach((d) => (d.open = true)); document.querySelector(".hood-field").scrollIntoView({ block: "start" }); });
    await p.click(".side .area-row:has(input[value='Lake View'])");
    await p.waitForTimeout(100);
  }],
  // Quick clicks: three neighborhoods tapped fast must all still be ticked once the page settles.
  ["mobile-where-quick", phone, "/chicago?when=month", false, async (p) => {
    await openSheet(p);
    await p.evaluate(() => { document.querySelectorAll(".side").forEach((d) => (d.open = true)); document.querySelector(".hood-field").scrollIntoView({ block: "start" }); });
    for (const v of ["Loop", "Lake View", "West Town"]) { await p.click(`.side .area-row:has(input[value='${v}'])`); await p.waitForTimeout(120); }
    await p.waitForTimeout(3000);
    const on = await p.$$eval(".side input[name=hood]:checked", (xs) => xs.map((x) => x.value));
    console.log("quick-click check:", JSON.stringify(on), "url:", p.url());
  }],
  // Ticking "All of North Side" keeps the section open after the page updates.
  ["mobile-where-all-stays-open", phone, "/chicago?when=month", false, async (p) => {
    await openSheet(p);
    await p.evaluate(() => document.querySelector(".hood-field").scrollIntoView({ block: "start" }));
    const side = p.locator("details.side").filter({ has: p.locator("summary", { hasText: /^North Side/ }) });
    await side.locator("summary").click();
    await side.locator(".select-all").click();
    await p.waitForTimeout(3000);
    console.log("all-stays-open check:", await side.evaluate((d) => d.open), "url:", p.url());
  }],
  // Two chips removed quickly: both go right away, and both stay gone once the page settles.
  ["desktop-filter-no-reload", desktop, "/chicago?when=week&day=__TOMORROW__", false, async (p) => {
    await p.evaluate(() => {
      window.__alive = 1;
      window.__seen = { skeleton: false, removedMain: false };
      new MutationObserver(() => {
        if (document.querySelector(".sk-list")) window.__seen.skeleton = true;
        if (!document.querySelector(".line-area")) window.__seen.removedMain = true;
      }).observe(document.body, { childList: true, subtree: true });
      const f = document.getElementById("filters");
      f.__mark = 1;
      window.__inputs = [...f.querySelectorAll("input")];
      window.__scrollBefore = window.scrollY;
    });
    await p.click('.filters input[name="cat"] + span, .filters label:has(input[name="cat"])');
    await p.waitForTimeout(60);
    console.log("preview hid right away:", await p.evaluate(() => document.querySelectorAll("li.event[data-prehide]").length));
    await p.waitForTimeout(190);
    await p.screenshot({ path: "shots/desktop-filter-mid.jpg", type: "jpeg", quality: 60 });
    const t0 = Date.now();
    await p.waitForFunction(() => !document.documentElement.hasAttribute("data-loading"), null, { timeout: 8000 }).catch(() => {});
    const waited = Date.now() - t0 + 250;
    await p.waitForTimeout(800);
    console.log("filter click:", JSON.stringify({
      url: new URL(p.url()).search, msUntilDone: waited,
      alive: await p.evaluate(() => window.__alive === 1), seen: await p.evaluate(() => window.__seen),
      sameForm: await p.evaluate(() => document.getElementById("filters").__mark === 1),
      inputsKept: await p.evaluate(() => window.__inputs.every((i) => i.isConnected)),
      scrollKept: await p.evaluate(() => window.scrollY === window.__scrollBefore),
      checked: await p.evaluate(() => [...document.querySelectorAll('#filters input[name="cat"]:checked')].map((i) => i.value)),
    }));
  }],
  ["desktop-when-link", desktop, "/chicago?when=week", false, async (p) => {
    const link = p.locator('#filters a[href*="when="]:visible').first();
    if (await link.count()) {
      await link.click();
      await p.waitForTimeout(120);
      console.log("when link: sidebar opacity", await p.evaluate(() => getComputedStyle(document.querySelector(".sidebar")).opacity),
        "nav attr", JSON.stringify(await p.evaluate(() => document.documentElement.getAttribute("data-nav"))));
    } else console.log("when link: none (pills are inputs)");
    await p.waitForTimeout(800);
  }],
  ["desktop-chips-quick", desktop, "/chicago?when=week&cat=music&cat=comedy&price=20", false, async (p) => {
    await p.click(".applied a[aria-label='Remove Music']");
    await p.waitForTimeout(80);
    await p.click(".applied a[aria-label='Remove Comedy']");
    const right = await p.$$eval(".applied .chip", (xs) => xs.map((x) => x.textContent.trim()));
    await p.waitForTimeout(3000);
    const after = await p.$$eval(".applied .chip", (xs) => xs.map((x) => x.textContent.trim()));
    console.log("chips-quick check:", JSON.stringify({ right, after }), "url:", p.url());
  }],
  ["mobile-rochester-preview", phone, "/rochester?when=week", false],
  ["dark-mobile-rochester-preview", phone, "/rochester?when=week", false],
  ["desktop-where-regions", desktop, "/chicago?when=month&region=North+Side&region=Downtown&hood=Lower+West+Side", false, async (p) => {
    await p.evaluate(() => { document.querySelectorAll(".side").forEach((d) => (d.open = true)); document.querySelector(".hood-field").scrollIntoView({ block: "start" }); });
  }],
  ["mobile-custom-sheet", phone, "/chicago?when=custom&from=__DAY2__&to=__DAY6__", false, openSheet],
  ["mobile-login", phone, "/login", false],
  ["mobile-pick-city", phone, "/?pick=1", false],
  ["mobile-ny-preview", phone, "/ny?when=week", false],
  ["desktop-ny-preview", desktop, "/ny?when=week", false],
  ["dark-mobile-ny-preview", phone, "/ny?when=week", false],
  ["desktop-pick-city", desktop, "/?pick=1", false],
  ["tablet-pick-city", { width: 700, height: 700 }, "/?pick=1", false],
  ["mobile-city-menu", phone, "/chicago?when=week", false, async (p) => { await p.click(".city-switch > summary"); await p.waitForTimeout(150); }],
  ["legacy-redirect", phone, "/?when=week&cat=music", false],
  // These need an event on screen. Sample events are offsets from today, and late in the
  // evening today's have all ended, so they look at tomorrow.
  ["mobile-menu", phone, "/chicago?when=week&day=__TOMORROW__", false, async (p) => { await p.click(".event .ev-menu > summary"); await p.waitForTimeout(150); }],
  ["mobile-saved-nudge", phone, "/chicago?when=week&day=__TOMORROW__", false, async (p) => { await p.click(".event .save"); await p.waitForTimeout(300); }],
  ["mobile-event-page", phone, "/e/__FIRST__", false],
  ["mobile-calendar-open", phone, "/chicago?when=custom", false, async (p) => { await openSheet(p); }],
  ["mobile-calendar-picking", phone, "/chicago?when=custom&from=__DAY2__&to=__DAY2__&pick=1", false, async (p) => { await openSheet(p); }],
  ["mobile-calendar-picked", phone, "/chicago?when=custom&from=__DAY2__&to=__DAY6__", false, async (p) => { await openSheet(p); }],
  ["mobile-where", phone, "/chicago?when=week&hood=Lower%20West%20Side", false, async (p) => { await openSheet(p); await p.evaluate(() => document.querySelector(".hood-field").scrollIntoView()); }],
  ["mobile-suggest", phone, "/chicago?when=week", false, async (p) => { await p.fill("#q", "pil"); await p.waitForTimeout(800); }],
  ["mobile-search", phone, "/chicago?when=week&q=jazz", false],
  ["mobile-pilsen", phone, "/chicago?when=week&q=pilsen", false],
  ["mobile-list-picker", phone, "/chicago?when=week&day=__TOMORROW__", false, async (p) => { await p.click(".event .ev-menu > summary"); await p.click("text=Add to a group"); await p.waitForTimeout(600); }],
  ["mobile-lists", phone, "/lists", false],
  ["mobile-classics", phone, "/chicago/classics", false],
  ["mobile-classic-event", phone, "/e/__GREENMILL__", false, async (p) => { await p.evaluate(() => window.scrollTo(0, 500)); }],
  ["laptop-home", laptop, "/chicago?when=week", false],
  ["laptop-classics", laptop, "/chicago/classics", false],
  ["mobile-classic-page", phone, "/c/green-mill", false],
  ["desktop-home-spotlight", desktop, "/chicago?when=week", false],
  // dark-* run with the device set to dark mode
  ["dark-desktop-filtered", desktop, "/chicago?when=week&cat=music&cat=comedy&price=20", false],
  ["dark-mobile-week", phone, "/chicago?when=week", false],
  ["dark-mobile-sheet", phone, "/chicago?when=week&cat=music", false, openSheet],
  ["dark-mobile-calendar", phone, "/chicago?when=custom&from=__DAY2__&to=__DAY2__&pick=1", false, openSheet],
  ["dark-mobile-menu", phone, "/chicago?when=week&day=__TOMORROW__", false, async (p) => { await p.click(".event .ev-menu > summary"); await p.waitForTimeout(150); }],
  ["dark-mobile-event-page", phone, "/e/__FIRST__", false],
  ["dark-desktop-pick-city", desktop, "/?pick=1", false],
  // Make it a night (sample mode: classics only, no restaurants or nearby events). Maps load tiles.
  ["mobile-night-start", phone, "/chicago/night?t=m", true, async (p) => p.waitForTimeout(1500)],
  ["mobile-night-pin", phone, "/chicago/night?at=41.8836,-87.6302", true, async (p) => p.waitForTimeout(1500)],
  ["mobile-night-pin-popup", phone, "/chicago/night?at=41.8836,-87.6302&ride=1", false, async (p) => {
    await p.waitForTimeout(1500);
    await p.click(".pin-wrap:has(.pin-do)");
    await p.waitForTimeout(400);
    console.log("pin→row check:", await p.$$eval("[data-pin].pin-hl", (xs) => xs.map((x) => x.dataset.pin)));
  }],
  ["mobile-night-chosen", phone, "/chicago/night?at=41.8836,-87.6302&eat=c:lou-mitchells&do=c:the-rookery", true, async (p) => p.waitForTimeout(1500)],
  ["desktop-night-chosen", desktop, "/chicago/night?at=41.8836,-87.6302&eat=c:lou-mitchells&do=c:the-rookery&ride=1", false, async (p) => p.waitForTimeout(1500)],
  ["mobile-night-event", phone, "/chicago/night?e=__GREENMILL__", true, async (p) => p.waitForTimeout(1500)],
  ["mobile-plan", phone, "/chicago/plan?at=41.8836,-87.6302&eat=c:lou-mitchells&do=c:the-rookery", true, async (p) => p.waitForTimeout(1500)],
  ["dark-mobile-plan", phone, "/chicago/plan?at=41.8836,-87.6302&eat=c:lou-mitchells&do=c:the-rookery", true, async (p) => p.waitForTimeout(1500)],
  ["mobile-night-morning", phone, "/chicago/night?at=41.8836,-87.6302&t=m", true, async (p) => p.waitForTimeout(1500)],
  ["mobile-night-short-ride", phone, "/chicago/night?at=41.8836,-87.6302&r=2.5&t=a", false, async (p) => p.waitForTimeout(1500)],
  ["mobile-saved-after-ny", phone, "/ny", false, async (p) => {
    await p.click('.tabs a[href="/groups"]');
    await p.waitForURL("**/groups");
    await p.waitForTimeout(300);
    console.log("city on Saved after New York:", await p.textContent(".city-switch summary"));
  }],
  ["mobile-switch-keeps-section", phone, "/ny/classics", false, async (p) => {
    await p.click(".city-switch > summary");
    await p.click('.city-menu a:has-text("Chicago")');
    await p.waitForURL("**/chicago/classics**");
    console.log("switch from NY Classics went to:", new URL(p.url()).pathname);
    await p.goto(p.url().replace(/\/chicago\/classics.*/, "/saved"));
    await p.click(".city-switch > summary");
    await p.click('.city-menu a:has-text("New York")');
    await p.waitForTimeout(300);
    console.log("switch on Saved stays:", new URL(p.url()).pathname, await p.textContent(".city-switch summary"));
  }],
  ["dark-mobile-menu", phone, "/chicago?when=week&day=__TOMORROW__", false, async (p) => { await p.click(".event .ev-menu > summary"); await p.waitForTimeout(150); }],
  ["mobile-groups", phone, "/groups", false],
  ["mobile-just-me-signed-out", phone, "/saved", false],
  ["mobile-event-night-cta", phone, "/e/__GREENMILL__", false, async (p) => p.evaluate(() => document.querySelector(".night-cta")?.scrollIntoView({ block: "center" }))],
];

const dayN = (n) => new Date(Date.now() + n * 86400_000).toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
const browser = await chromium.launch();
for (const [name, viewport, path, fullPage, action] of shots) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, colorScheme: name.startsWith("dark-") ? "dark" : "light" });
  let url = path.replace("__DAY2__", dayN(2)).replace("__DAY4__", dayN(4)).replace("__DAY6__", dayN(6));
  if (url.includes("__TOMORROW__")) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
    const t = new Date(today + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + 1);
    url = url.replace("__TOMORROW__", t.toISOString().slice(0, 10));
  }
  if (url.includes("__FIRST__")) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
    const t = new Date(today + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + 1);
    const j = await (await fetch(base + "/api/events?when=week&day=" + t.toISOString().slice(0, 10))).json();
    url = url.replace("__FIRST__", j.events?.[0]?.id ?? "none");
  }
  if (url.includes("__GREENMILL__")) {
    const j = await (await fetch(base + "/api/events?when=month&q=jazz")).json();
    const gm = (j.events ?? []).find((e) => /green mill/i.test(e.venue_name ?? ""));
    url = url.replace("__GREENMILL__", gm?.id ?? "none");
  }
  await page.goto(base + url, { waitUntil: "networkidle" });
  if (name === "legacy-redirect") console.log(`REDIRECT ${url} -> ${page.url().replace(base, "")}`);
  if (action) await action(page);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 70, fullPage });
  await page.close();
}
// Jump check: tapping filters should leave the page and the sheet where they were.
async function jumpCheck(label, viewport, prep, scroller) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  await page.goto(base + "/chicago?when=week", { waitUntil: "networkidle" });
  await prep(page);
  const before = await page.evaluate(scroller);
  const steps = [];
  for (const sel of ["input[name=hood] >> nth=0", "input[name=cat] >> nth=1", "input[name=price] >> nth=1", "input[name=hood] >> nth=1"]) {
    const box = page.locator(sel);
    if (!(await box.count())) continue;
    const pre = await page.evaluate(scroller);
    await box.evaluate((el) => el.click()); // a real tap, without scrolling it into view first
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    steps.push(`${pre}->${await page.evaluate(scroller)}`);
  }
  console.log(`JUMPCHECK ${label}: before=${before} after=${steps.join(",")} url=${page.url().split("?")[1]}`);
  await page.screenshot({ path: `${out}/jump-${label}.jpg`, type: "jpeg", quality: 70 });
  await page.close();
}
await jumpCheck("phone-sheet", phone, async (p) => {
  await openSheet(p);
  await p.evaluate(() => { const b = document.querySelector(".sheet-body"); b.scrollTop = b.scrollHeight; });
  await p.evaluate(() => document.querySelectorAll("details.side").forEach((d) => (d.open = true)));
  await p.evaluate(() => { const b = document.querySelector(".sheet-body"); b.scrollTop = 700; });
}, () => Math.round(document.querySelector(".sheet-body").scrollTop) + "/" + Math.round(window.scrollY));
await jumpCheck("desktop", desktop, async (p) => {
  await p.evaluate(() => document.querySelectorAll("details.side").forEach((d) => (d.open = true)));
  await p.evaluate(() => window.scrollTo(0, 600));
}, () => String(Math.round(window.scrollY)));

// Day arrows: from the top the page stays put; from deep in the list it returns to the list top.
{
  const page = await browser.newPage({ viewport: desktop, deviceScaleFactor: 1 });
  await page.goto(base + "/chicago?when=week", { waitUntil: "networkidle" });
  const res = [];
  for (const start of [0, 1500]) {
    await page.evaluate((y) => window.scrollTo(0, y), start);
    const pre = await page.evaluate(() => Math.round(window.scrollY));
    await page.locator("a.arrow").last().evaluate((el) => el.click());
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    const listTop = await page.evaluate(() => Math.round(document.getElementById("events").getBoundingClientRect().top));
    res.push(`${pre}->${await page.evaluate(() => Math.round(window.scrollY))} (list top at ${listTop})`);
  }
  console.log(`JUMPCHECK day-arrows: ${res.join(", ")} url=${page.url().split("?")[1]}`);
  await page.close();
}

// Phase 14: every tap shows at once, and nothing sends the page back to the top.
{
  const watch = (p) => p.evaluate(() => {
    window.__seen = { skeleton: false };
    new MutationObserver(() => { if (document.querySelector(".sk-list")) window.__seen.skeleton = true; })
      .observe(document.body, { childList: true, subtree: true });
  });
  const settle = async (p) => {
    await p.waitForFunction(() => !document.documentElement.hasAttribute("data-loading"), null, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(400);
  };
  // Show more, from far down the page (sample data: limit=2 so there's a "Show more").
  {
    const p = await browser.newPage({ viewport: phone, deviceScaleFactor: 1 });
    await p.goto(base + "/chicago?when=week&limit=2&day=" + dayN(1), { waitUntil: "networkidle" });
    await watch(p);
    const more = p.locator(".more a");
    if (await more.count()) {
      await more.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const pre = await p.evaluate(() => Math.round(window.scrollY));
      // Timeline of scroll position and page height, to see what moves the page.
      await p.evaluate(() => {
        window.__tl = [];
        let last = "";
        const tick = () => {
          const v = `${Math.round(window.scrollY)}/${document.documentElement.scrollHeight}`;
          if (v !== last) { window.__tl.push(`${Math.round(performance.now())}:${v}`); last = v; }
          if (window.__tl.length < 60) requestAnimationFrame(tick);
        };
        tick();
        const orig = window.scrollTo.bind(window);
        window.scrollTo = (...a) => { window.__tl.push("scrollTo " + JSON.stringify(a) + " " + new Error().stack.split("\n").slice(2, 5).join(" | ")); return orig(...a); };
        const origInto = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = function (...a) { window.__tl.push("scrollIntoView " + (this.id || this.className) + " " + new Error().stack.split("\n").slice(2, 4).join(" | ")); return origInto.apply(this, a); };
        const origFocus = HTMLElement.prototype.focus;
        HTMLElement.prototype.focus = function (...a) { window.__tl.push("focus " + this.tagName + "." + this.className + " " + JSON.stringify(a)); return origFocus.apply(this, a); };
      });
      await more.evaluate((el) => el.click());
      await p.waitForTimeout(40);
      const label = await more.textContent().catch(() => "");
      await settle(p);
      console.log("PHASE14 show-more timeline:", JSON.stringify(await p.evaluate(() => window.__tl)));
      console.log("PHASE14 show-more:", JSON.stringify({ pre, after: await p.evaluate(() => Math.round(window.scrollY)), labelRightAway: label,
        seen: await p.evaluate(() => window.__seen), url: new URL(p.url()).search }));
    } else console.log("PHASE14 show-more: no Show more link");
    await p.screenshot({ path: `${out}/p14-show-more.jpg`, type: "jpeg", quality: 70 });
    await p.close();
  }
  // Custom: the calendar is there the moment Custom is tapped; the first date tap needs no load.
  {
    const p = await browser.newPage({ viewport: phone, deviceScaleFactor: 1 });
    await p.goto(base + "/chicago?when=week", { waitUntil: "networkidle" });
    await openSheet(p);
    const t0 = Date.now();
    await p.locator("input[name=when][value=custom]").evaluate((el) => el.click());
    const shown = await p.evaluate(() => getComputedStyle(document.querySelector(".cal-wrap")).display !== "none");
    const ms = Date.now() - t0;
    await settle(p);
    const before = p.url();
    await p.locator(".month td a").nth(3).evaluate((el) => el.click());
    await p.waitForTimeout(150);
    const firstTap = { status: await p.textContent(".cal-status"), urlSame: p.url() === before };
    await p.locator(".month td a").nth(6).evaluate((el) => el.click());
    await p.waitForTimeout(60);
    const rangeRightAway = await p.$$eval(".month td.in", (xs) => xs.length);
    await settle(p);
    console.log("PHASE14 custom:", JSON.stringify({ calendarShownRightAway: shown, ms, firstTap, rangeRightAway,
      url: new URL(p.url()).search, sheetOpen: await p.evaluate(() => document.getElementById("filter-sheet").open) }));
    await p.screenshot({ path: `${out}/p14-custom.jpg`, type: "jpeg", quality: 70 });
    await p.close();
  }
  // When pills: the sheet keeps its scroll; the page behind the sheet can't scroll.
  {
    const p = await browser.newPage({ viewport: phone, deviceScaleFactor: 1 });
    await p.goto(base + "/chicago?when=week", { waitUntil: "networkidle" });
    await openSheet(p);
    const locked = await p.evaluate(() => getComputedStyle(document.documentElement).overflow);
    await p.evaluate(() => { document.querySelector(".sheet-body").scrollTop = 120; });
    const steps = [];
    for (const v of ["month", "weekend", "today"]) {
      const pre = await p.evaluate(() => Math.round(document.querySelector(".sheet-body").scrollTop));
      await p.locator(`input[name=when][value=${v}]`).evaluate((el) => el.click());
      await settle(p);
      steps.push(`${v}:${pre}->${await p.evaluate(() => Math.round(document.querySelector(".sheet-body").scrollTop))}`);
    }
    console.log("PHASE14 when-in-sheet:", JSON.stringify({ htmlOverflowWhileOpen: locked, steps }));
    await p.close();
  }
  // What: "All kinds" then the list. Clear all, pick music; then rapid ticks and the Show button.
  {
    const p = await browser.newPage({ viewport: phone, deviceScaleFactor: 1 });
    await p.goto(base + "/chicago?when=week", { waitUntil: "networkidle" });
    const startOn = await p.$$eval("input[name=cat]:checked", (xs) => xs.length);
    await openSheet(p);
    await p.locator("input[data-all-for=cat]").evaluate((el) => el.click());
    const afterAllOff = await p.$$eval("input[name=cat]:checked", (xs) => xs.length);
    await p.locator("input[name=cat][value=music]").evaluate((el) => el.click());
    const allBox = await p.locator("input[data-all-for=cat]").evaluate((el) => ({ checked: el.checked, mixed: el.indeterminate }));
    await settle(p);
    console.log("PHASE14b what:", JSON.stringify({ startOn, afterAllOff, allBox, after: await p.$$eval("input[name=cat]:checked", (xs) => xs.map((x) => x.value)),
      url: new URL(p.url()).search, chips: await p.$$eval(".applied .chip", (xs) => xs.map((x) => x.textContent.trim())) }));
    await p.evaluate(() => document.querySelector(".cats").scrollIntoView({ block: "start" }));
    await p.screenshot({ path: `${out}/p14-what-list.jpg`, type: "jpeg", quality: 70 });
    // Rapid ticks, then Show events right away.
    for (const v of ["comedy", "theater", "arts"]) await p.locator(`input[name=cat][value=${v}]`).evaluate((el) => el.click());
    await p.waitForTimeout(100);
    await p.locator(".sheet-foot .sheet-done").click();
    const closed = await p.evaluate(() => !document.getElementById("filter-sheet").open);
    await settle(p);
    console.log("PHASE14b show-button:", JSON.stringify({ closed, cats: await p.$$eval("input[name=cat]:checked", (xs) => xs.map((x) => x.value)), url: new URL(p.url()).search }));
    await p.close();
  }
  // Bouncing around: many quick taps while results are still loading. Nothing in the sheet is
  // ever redrawn (same DOM nodes), its scroll stays, and the last taps win.
  {
    const p = await browser.newPage({ viewport: phone, deviceScaleFactor: 1 });
    await p.goto(base + "/chicago?when=week", { waitUntil: "networkidle" });
    await openSheet(p);
    await p.evaluate(() => {
      window.__marks = [...document.querySelectorAll("#filters input")];
      document.querySelector(".sheet-body").scrollTop = 260;
    });
    const tap = (sel) => p.locator(sel).first().evaluate((el) => el.click());
    const steps = [
      "input[name=when][value=month]", "input[data-all-for=cat]", "input[name=cat][value=music]",
      "input[name=when][value=today]", "input[name=price][value=free]", "input[name=cat][value=comedy]",
      "input[name=time][value=evening]", "input[name=when][value=weekend]", "input[name=cat][value=music]",
      "input[name=price][value=any]", "input[name=cl]", "input[name=cl]",
    ];
    for (const [i, sel] of steps.entries()) {
      await tap(sel);
      await p.waitForTimeout([60, 250, 30, 500, 90, 400, 20, 700, 150, 60, 300, 50][i]);
    }
    await settle(p);
    await p.waitForTimeout(1500);
    const r = await p.evaluate(() => {
      const now = [...document.querySelectorAll("#filters input")];
      const q = new URLSearchParams(location.search);
      return {
        sameNodes: now.length === window.__marks.length && now.every((n, i) => n === window.__marks[i]),
        sheetScroll: Math.round(document.querySelector(".sheet-body").scrollTop),
        when: document.querySelector("input[name=when]:checked")?.value, urlWhen: q.get("when"),
        cats: [...document.querySelectorAll("input[name=cat]:checked")].map((x) => x.value), urlCats: q.getAll("cat"),
        price: document.querySelector("input[name=price]:checked")?.value, urlPrice: q.get("price"),
        cl: document.querySelector("input[name=cl]").checked, urlCl: q.get("cl"),
      };
    });
    console.log("PHASE14c bounce:", JSON.stringify(r));
    // Then a change from outside the sheet: the Comedy chip's ×. The box follows, in place.
    await p.locator(".sheet-close").click();
    const x = p.locator('.applied a[aria-label="Remove Comedy"]');
    if (await x.count()) {
      await x.first().click();
      await settle(p);
      console.log("PHASE14c chip:", JSON.stringify(await p.evaluate(() => ({
        sameNodes: [...document.querySelectorAll("#filters input")].every((n, i) => n === window.__marks[i]),
        comedy: document.querySelector("input[name=cat][value=comedy]").checked, url: location.search }))));
    } else console.log("PHASE14c chip: no Comedy chip");
    await p.close();
  }
  // Classics only.
  {
    const p = await browser.newPage({ viewport: phone, deviceScaleFactor: 1 });
    await p.goto(base + "/chicago?when=month", { waitUntil: "networkidle" });
    await openSheet(p);
    await p.locator("input[name=cl]").evaluate((el) => el.click());
    await settle(p);
    console.log("PHASE14b classics:", JSON.stringify({ url: new URL(p.url()).search,
      events: await p.$$eval(".line li.event", (xs) => xs.length), badges: await p.$$eval(".line li.event .classic-badge", (xs) => xs.length),
      days: await p.$$eval(".stops a .n", (xs) => xs.map((x) => x.textContent).join(",")) }));
    await p.evaluate(() => document.querySelector(".when").scrollIntoView({ block: "start" }));
    await p.screenshot({ path: `${out}/p14-radios.jpg`, type: "jpeg", quality: 70 });
    await p.close();
  }
  // Where: the map, and tapping a region on it.
  {
    const p = await browser.newPage({ viewport: phone, deviceScaleFactor: 1 });
    await p.goto(base + "/chicago?when=month&hood=Lower+West+Side", { waitUntil: "networkidle" });
    await openSheet(p);
    await p.evaluate(() => document.querySelector(".hood-field").scrollIntoView({ block: "start" }));
    await p.locator('.region-map path[aria-label="North Side"]').click();
    await p.waitForTimeout(80);
    const right = await p.getAttribute('.region-map path[aria-label="North Side"]', "class");
    await settle(p);
    console.log("PHASE14 map:", JSON.stringify({ right, url: new URL(p.url()).search }));
    await p.evaluate(() => document.querySelector(".hood-field").scrollIntoView({ block: "start" }));
    await p.screenshot({ path: `${out}/p14-where-map.jpg`, type: "jpeg", quality: 70 });
    await p.close();
  }
  // Time strip: jump to the evening.
  {
    const p = await browser.newPage({ viewport: phone, deviceScaleFactor: 1 });
    await p.goto(base + "/chicago?when=week&day=" + dayN(1), { waitUntil: "networkidle" });
    const slots = await p.$$eval(".time-strip button", (xs) => xs.map((x) => x.textContent));
    const btn = p.locator(".time-strip button").last();
    if (await btn.count()) await btn.click();
    await p.waitForTimeout(700);
    console.log("PHASE14 time-strip:", JSON.stringify({ slots, scrollY: await p.evaluate(() => Math.round(window.scrollY)),
      lit: await p.$$eval(".time-strip [aria-current]", (xs) => xs.map((x) => x.textContent)) }));
    await p.screenshot({ path: `${out}/p14-time-strip.jpg`, type: "jpeg", quality: 70 });
    await p.close();
  }
  // Day strip: the tapped day lights up before the new day arrives.
  {
    const p = await browser.newPage({ viewport: phone, deviceScaleFactor: 1 });
    await p.goto(base + "/chicago?when=week", { waitUntil: "networkidle" });
    await watch(p);
    await p.locator(".stops li a").nth(2).evaluate((el) => el.click());
    await p.waitForTimeout(40);
    const lit = await p.$$eval(".stops a[data-picked]", (xs) => xs.length);
    await settle(p);
    console.log("PHASE14 day-tap:", JSON.stringify({ litRightAway: lit, seen: await p.evaluate(() => window.__seen), current: await p.textContent(".stops a.current .num") }));
    await p.close();
  }
}

// The live site, with real data: what does a filter click look like there? (Read-only; a click
// on a filter only changes the address.)
try {
  const page = await browser.newPage({ viewport: desktop, deviceScaleFactor: 1 });
  await page.goto("https://lastminuteplanners.vercel.app/chicago?when=week", { waitUntil: "networkidle", timeout: 30000 });
  await page.evaluate(() => {
    window.__alive = 1;
    window.__seen = { skeleton: false };
    new MutationObserver(() => { if (document.querySelector(".sk-list")) window.__seen.skeleton = true; })
      .observe(document.body, { childList: true, subtree: true });
    const f = document.getElementById("filters");
    if (f) f.__mark = 1;
  });
  for (const sel of ['#filters input[name="cat"] >> nth=0', '#filters input[name="when"] >> nth=1', '#filters input[name="price"] >> nth=1']) {
    const t0 = Date.now();
    await page.locator(sel).evaluate((el) => el.click());
    const marks = [];
    for (const ms of [100, 300, 700]) {
      await page.waitForTimeout(ms - (Date.now() - t0) > 0 ? ms - (Date.now() - t0) : 0);
      marks.push(await page.evaluate(() => ({
        loading: document.documentElement.hasAttribute("data-loading"), nav: document.documentElement.getAttribute("data-nav"),
        lineOpacity: getComputedStyle(document.querySelector(".line-area") ?? document.body).opacity,
        sidebarOpacity: getComputedStyle(document.querySelector(".sidebar") ?? document.body).opacity,
      })));
    }
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-loading"), null, { timeout: 10000 }).catch(() => {});
    const done = Date.now() - t0;
    console.log("LIVE", sel, JSON.stringify({ doneMs: done, marks, alive: await page.evaluate(() => window.__alive === 1),
      sameForm: await page.evaluate(() => document.getElementById("filters")?.__mark === 1), seen: await page.evaluate(() => window.__seen) }));
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: `${out}/live-after-filters.jpg`, type: "jpeg", quality: 60 });
  await page.close();
} catch (e) {
  console.log("LIVE check skipped:", e.message);
}

await browser.close();
console.log("saved", shots.length, "screenshots to", out);
