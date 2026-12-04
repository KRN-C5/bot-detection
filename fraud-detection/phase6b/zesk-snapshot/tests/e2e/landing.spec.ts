import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const overflow = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("landing page", () => {
  test("every link on the page points at a route that exists", async ({ page }) => {
    await page.goto("/");
    const hrefs = await page.locator("a[href^='/']").evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute("href")!.split(/[?#]/)[0]!).filter(Boolean))]);
    expect(hrefs.length).toBeGreaterThan(8);
    // Checked against the app's own route files, so the check costs no requests.
    const appDir = join(process.cwd(), "apps/web/src/app");
    const hasPage = (segments: string[], dir: string): boolean => {
      if (segments.length === 0) return existsSync(join(dir, "page.tsx"));
      const [head, ...rest] = segments;
      const entries = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
      return entries.some((entry) => {
        if (entry.name.startsWith("(")) return hasPage(segments, join(dir, entry.name));
        if (entry.name === head || entry.name.startsWith("[")) return hasPage(rest, join(dir, entry.name));
        return false;
      });
    };
    for (const href of hrefs) expect(hasPage(href.split("/").filter(Boolean), appDir), href).toBe(true);
  });

  test("the hero is usable at once: actions work before any animation ends", async ({ page }) => {
    await page.goto("/", { waitUntil: "commit" });
    await page.getByRole("main").getByRole("link", { name: "Explore campaigns" }).click();
    await expect(page).toHaveURL(/\/discover/);
  });

  test("scrolling tells the creator story in four steps, one clip throughout", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const story = page.locator("section.zs");
    await expect(story).toHaveAttribute("data-scene", "live");
    const box = (await story.boundingBox())!;
    const top = box.y + (await page.evaluate(() => window.scrollY));
    const travel = box.height - 900;
    const headings = ["Your next opportunity is already here.", "Create what people want to watch.", "Every view tells a story.", "Make your creativity count."];
    for (let step = 0; step < 4; step += 1) {
      await page.evaluate((y) => window.scrollTo(0, y), top + travel * ((step + 0.5) / 4));
      await expect(story).toHaveAttribute("data-step", String(step));
      await expect(story.getByRole("heading", { name: headings[step]! })).toBeVisible();
      await expect(story.locator(`.zs-layer[data-i="${step}"]`)).toHaveCSS("opacity", "1");
    }
    // Native scrolling: the page position is exactly what was asked for, nothing hijacks it.
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(Math.round(top + travel * 0.875));
    // Scrolling back plays it in reverse.
    await page.evaluate((y) => window.scrollTo(0, y), top + travel * 0.1);
    await expect(story).toHaveAttribute("data-step", "0");
  });

  test("with reduced motion the story is plain stacked content, fully readable", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto("/");
    const story = page.locator("section.zs");
    await expect(story).not.toHaveAttribute("data-scene", "live");
    for (const name of ["Your next opportunity is already here.", "Create what people want to watch.", "Every view tells a story.", "Make your creativity count."]) {
      await expect(story.getByRole("heading", { name })).toBeVisible();
    }
    await expect(story.locator(".zs-pin")).toHaveCSS("position", "static");
    await context.close();
  });

  test("without JavaScript the whole page is still there", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Attention has value." })).toBeVisible();
    for (const name of ["Every view tells a story.", "Launch ideas. Reach audiences.", "Clarity behind every campaign.", "One line from budget to payout.", "The future of content is yours to create."]) {
      await expect(page.getByRole("heading", { name })).toBeVisible();
    }
    await context.close();
  });

  test("the showcase is a working model: tabs, a campaign, a time range", async ({ page }) => {
    await page.goto("/");
    const showcase = page.locator("section.zx");
    await showcase.scrollIntoViewIfNeeded();
    const tabs = showcase.getByRole("tablist", { name: "Product areas" });
    await expect(tabs.getByRole("tab", { name: "Discover" })).toHaveAttribute("aria-selected", "true");

    // Picking a campaign changes the detail beside it, with that campaign's own terms.
    const cards = showcase.getByRole("list", { name: "Campaigns" }).getByRole("button");
    const second = (await cards.nth(1).locator(".zh-card-title").textContent())!;
    await cards.nth(1).click();
    await expect(showcase.locator(".zx-detail-title")).toHaveText(second);
    await expect(showcase.getByRole("link", { name: "Open campaign" })).toHaveAttribute("href", /^\/campaigns\//);

    // Arrow keys move between areas.
    await tabs.getByRole("tab", { name: "Discover" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.getByRole("tab", { name: "Creator" })).toHaveAttribute("aria-selected", "true");
    await showcase.getByRole("button", { name: "Submitted" }).click();
    await expect(showcase.getByText("Not verified yet")).toBeVisible();
    await expect(showcase.getByText("After approval")).toBeVisible();
    await showcase.getByRole("button", { name: "Paid" }).click();
    await expect(showcase.getByText("In your wallet")).toBeVisible();
    await expect(showcase.getByText(/Example figures/)).toBeVisible();

    await tabs.getByRole("tab", { name: "Analytics" }).click();
    const big = showcase.locator(".zx-big");
    const month = await big.textContent();
    await showcase.getByRole("button", { name: "7 days" }).click();
    await expect(showcase.getByText("verified views, last 7 days")).toBeVisible();
    expect(await big.textContent()).toBe(month);
    await expect(showcase.getByRole("img", { name: /Example: verified views rising from/ })).toBeVisible();
  });

  test("no sideways scrolling at any supported width", async ({ page }) => {
    // One load, resized: the layout is pure CSS and the scroll scenes re-evaluate on resize.
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const width of [360, 390, 430, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: width < 600 ? 800 : 900 });
      await page.waitForTimeout(150);
      expect(await overflow(page), `${width}px`).toBeLessThanOrEqual(1);
    }
  });

  test("the mobile menu opens, lists the same destinations and closes", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    const menu = page.getByRole("dialog");
    for (const name of ["Discover", "For Creators", "For Brands", "Agencies", "Pricing"]) await expect(menu.getByRole("link", { name, exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  });

  test("search engines and social previews get real metadata", async ({ page, request }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("Zesk: attention has value");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /verified views/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /^https?:\/\/[^/]+\/?$/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/art\/og\.jpg$/);
    const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!) as { "@graph": Array<{ "@type": string }> };
    expect(data["@graph"].map((node) => node["@type"])).toEqual(["Organization", "WebSite", "FAQPage"]);
    expect(await page.locator("h1").count()).toBe(1);
    expect((await request.get("/sitemap.xml")).status()).toBe(200);
    expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /admin/");
    expect((await request.get("/art/og.jpg")).status()).toBe(200);
  });
});
