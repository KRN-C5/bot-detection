// Screenshot helper. Usage: node scripts/shoot.mjs <outDir> [width] [name filters...]
// Flags via env: FULL=0 (viewport only), MOTION=1 (allow motion), THEME=dark, WAIT=ms
import { chromium } from "@playwright/test";
const out = process.argv[2];
const width = Number(process.argv[3] ?? 1440);
const only = process.argv.slice(4);
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
const PAGES = [
  ["public", null, ["/", "/discover", "/pricing", "/login", "/campaigns/__TREND__"]],
  ["creator", "creator1@clipx.test", ["/app", "/app/submissions", "/app/wallet", "/app/campaigns", "/app/analytics", "/campaigns/__TREND__"]],
  ["brand", "brand@clipx.test", ["/brand", "/brand/new", "/brand/review", "/brand/payouts"]],
  ["admin", "admin@clipx.test", ["/admin", "/admin/campaigns", "/admin/submissions", "/admin/users", "/admin/brands", "/admin/payouts", "/admin/reports", "/admin/team", "/admin/settings", "/admin/audit"]],
  ["owner", "owner@clipx.test", ["/admin/team", "/admin/ledger"]],
];
const browser = await chromium.launch();
let trend = null;
for (const [who, email, paths] of PAGES) {
  if (only.length && !paths.some((p) => only.some((o) => `${who}${p.replace(/\//g, "_")}`.includes(o)))) continue;
  const ctx = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
    baseURL: BASE,
    reducedMotion: process.env.MOTION ? "no-preference" : "reduce",
    colorScheme: process.env.THEME === "dark" ? "dark" : "light",
    deviceScaleFactor: width < 600 ? 2 : 1,
    isMobile: width < 600,
    hasTouch: width < 600,
  });
  if (email) {
    const r = await ctx.request.post("/api/v1/auth/login", { data: { email, password: "Demo#12345" } });
    if (!r.ok()) console.log("login fail", email, r.status());
  }
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR", who, e.message.slice(0, 200)));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) console.log("CONSOLE", who, m.text().slice(0, 200)); });
  for (let p of paths) {
    if (p.includes("__TREND__")) {
      if (!trend) {
        const res = await ctx.request.get("/api/v1/campaigns/discover");
        trend = (await res.json())?.data?.trending?.[0]?.campaign?.slug;
      }
      p = `/campaigns/${trend}`;
    }
    const name = `${who}${p.replace(/\//g, "_")}`.replace(trend ?? "§", "__TREND__");
    if (only.length && !only.some((o) => name.includes(o))) continue;
    try {
      const resp = await page.goto(p, { waitUntil: "networkidle", timeout: 45000 });
      await page.waitForTimeout(Number(process.env.WAIT ?? 700));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await page.screenshot({ path: `${out}/${name}-${width}${process.env.THEME === "dark" ? "-dark" : ""}.png`, fullPage: process.env.FULL !== "0" });
      console.log("ok", resp?.status(), name, overflow > 1 ? `H-OVERFLOW ${overflow}px` : "");
    } catch (e) { console.log("fail", name, e.message.split("\n")[0]); }
  }
  await ctx.close();
}
await browser.close();
