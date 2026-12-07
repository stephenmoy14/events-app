// Temporary: screenshots of the live New York Where filter (phone and desktop).
import { chromium } from "playwright";
const base = "https://lastminuteplanners.vercel.app";
const b = await chromium.launch();
const shots = [
  ["phone-ny-where", { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true }],
  ["desktop-ny-where", { width: 1366, height: 900 }],
];
for (const [name, vp] of shots) {
  const ctx = await b.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor ?? 1, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch });
  const p = await ctx.newPage();
  await p.goto(base + "/ny?when=month", { waitUntil: "networkidle" });
  if (vp.isMobile) {
    const btn = p.locator("button:has-text('Filters'), summary:has-text('Filters')").first();
    if (await btn.count()) { await btn.click(); await p.waitForTimeout(500); }
  }
  const info = await p.evaluate(() => {
    const sides = [...document.querySelectorAll("details.side")].map((d) => ({
      side: d.querySelector("summary")?.textContent?.trim(), n: d.querySelectorAll("input[name=hood]").length }));
    const f = document.querySelector(".hood-field")?.getBoundingClientRect();
    return { sides, field: f && { x: f.x, y: f.y, w: f.width, h: f.height } };
  });
  console.log(name, JSON.stringify(info));
  await p.evaluate(() => document.querySelector(".hood-field")?.scrollIntoView({ block: "start" }));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `shots/${name}-closed.jpg`, type: "jpeg", quality: 55 });
  await p.evaluate(() => document.querySelectorAll("details.side").forEach((d) => (d.open = true)));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `shots/${name}-open.jpg`, type: "jpeg", quality: 55 });
  await p.evaluate(() => window.scrollBy(0, 700));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `shots/${name}-open-2.jpg`, type: "jpeg", quality: 55 });
  await ctx.close();
}
await b.close();
