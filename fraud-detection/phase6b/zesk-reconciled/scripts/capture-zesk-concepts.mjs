import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const concepts = path.join(root, "docs/zesk/concepts");

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
});

for (const [slug, title] of [
  ["direction-a-ledger", "The Ledger"],
  ["direction-b-cut", "The Cut"],
  ["direction-c-commons", "The Commons"],
]) {
  const url = `file://${path.join(concepts, `${slug}.html`)}`;
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({
    path: path.join(concepts, `${slug}.png`),
    type: "png",
  });
  console.log(`${title}: ${slug}.png`);
}

await browser.close();
