// Landing page capture. Usage: node scripts/shoot-landing.mjs <outDir> <width> [full|steps]
//   full   one full-page image with motion reduced (the stacked layout)
//   steps  viewport images down the page with motion on (the pinned choreography)
import { chromium } from "@playwright/test";
const [out, widthArg = "1440", mode = "full"] = process.argv.slice(2);
const width = Number(widthArg);
const height = width < 600 ? 844 : width < 1100 ? 1024 : 900;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width, height }, baseURL: process.env.BASE ?? "http://127.0.0.1:3000", reducedMotion: mode === "full" ? "reduce" : "no-preference", deviceScaleFactor: width < 600 ? 2 : 1, isMobile: width < 600, hasTouch: width < 600 });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) console.log("CONSOLE", m.text().slice(0, 300)); });
await page.goto(process.env.PATHNAME ?? "/", { waitUntil: "networkidle" });
await page.waitForTimeout(1400);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
console.log("width", width, overflow > 1 ? `H-OVERFLOW ${overflow}px` : "no overflow");
if (mode === "full") {
  // Walk the page once so lazy images and one-shot reveals have happened, then capture.
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < total; y += height * 0.8) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(120); }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/landing-${width}.png`, fullPage: true });
} else {
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  const stops = Number(process.env.STOPS ?? 16);
  for (let i = 0; i < stops; i += 1) {
    const y = Math.round(((total - height) * i) / (stops - 1));
    await page.evaluate((v) => window.scrollTo(0, v), y);
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${out}/landing-${width}-step-${String(i).padStart(2, "0")}.png` });
  }
}
await browser.close();
