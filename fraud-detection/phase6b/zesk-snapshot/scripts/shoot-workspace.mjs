// Screenshots of the submission workspace for each role.
// Usage: node scripts/shoot-workspace.mjs <outDir> <width> <role>:<path>[?tab=…] ...   (THEME=dark for dark mode)
// Example: node scripts/shoot-workspace.mjs shots 1440 admin:/admin/submissions/sub_x brand:/brand/review/sub_y?tab=analytics
import { chromium } from "@playwright/test";
const [out, widthArg, ...targets] = process.argv.slice(2);
const width = Number(widthArg ?? 1440);
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
const EMAIL = { creator: "creator1@clipx.test", brand: "brand@clipx.test", admin: "admin@clipx.test", owner: "owner@clipx.test" };
const browser = await chromium.launch();
const contexts = new Map();
for (const target of targets) {
  const [role, path] = [target.slice(0, target.indexOf(":")), target.slice(target.indexOf(":") + 1)];
  if (!contexts.has(role)) {
    const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, baseURL: BASE, reducedMotion: "reduce", colorScheme: process.env.THEME === "dark" ? "dark" : "light", deviceScaleFactor: width < 600 ? 2 : 1, isMobile: width < 600, hasTouch: width < 600 });
    const login = await ctx.request.post("/api/v1/auth/login", { data: { email: EMAIL[role], password: "Demo#12345" } });
    if (!login.ok()) console.log("login fail", role, login.status());
    contexts.set(role, ctx);
  }
  const page = await contexts.get(role).newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR", target, e.message.slice(0, 300)));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) console.log("CONSOLE", target, m.text().slice(0, 300)); });
  try {
    const resp = await page.goto(path, { waitUntil: "networkidle", timeout: 45000 });
    await page.waitForTimeout(Number(process.env.WAIT ?? 900));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const name = `${role}${path.replace(/[/?=&]/g, "_")}-${width}${process.env.THEME === "dark" ? "-dark" : ""}`;
    await page.screenshot({ path: `${out}/${name}.png`, fullPage: process.env.FULL !== "0" });
    console.log("ok", resp?.status(), name, overflow > 1 ? `H-OVERFLOW ${overflow}px` : "");
  } catch (e) { console.log("fail", target, e.message.split("\n")[0]); }
  await page.close();
}
await browser.close();
