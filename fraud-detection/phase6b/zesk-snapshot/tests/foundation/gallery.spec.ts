import { expect, test } from "@playwright/test";
import axe from "axe-core";
import { gzipSync } from "node:zlib";

for (const width of [360, 1440]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`gallery at ${width}px in ${colorScheme} mode`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.route("**/api/v1/auth/me", route => route.fulfill({ status: 401, body: "{}" }));
      const response = await page.goto("/dev/components");
      expect(response?.status()).toBe(200);
      await expect(page.getByText("Motion preference · Reduced")).toBeVisible();
      await expect(page.getByRole("progressbar", { name: "Budget allocated" })).toHaveAttribute("aria-valuenow", "42");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.addScriptTag({ content: axe.source });
      const violations = await page.evaluate(async () => (await window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
      })).violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })));
      expect(violations).toEqual([]);
      await page.screenshot({ path: info.outputPath("gallery.png"), fullPage: true });
      const trigger = page.getByRole("button", { name: "Read rules" });
      await trigger.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
      await page.getByRole("button", { name: "Check link" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "full post link" })).toContainText("full post link");
      await page.getByLabel("Preview state").selectOption("error");
      await expect(page.getByText("Balance unavailable.")).toBeVisible();
      await page.getByRole("button", { name: "Retry preview" }).click();
      await expect(page.getByText(/1,25,000/)).toBeVisible();
      const manual = colorScheme === "light" ? "dark" : "light";
      await page.getByRole("combobox", { name: "Theme", exact: true }).selectOption(manual);
      await page.getByLabel("Always reduce motion").check();
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", manual);
      await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
      await page.getByRole("combobox", { name: "Theme", exact: true }).selectOption("system");
      await expect(page.locator("html")).not.toHaveAttribute("data-theme");
    });
  }
}

test("gallery initial JavaScript budget", async ({ page }) => {
  await page.goto("/dev/components");
  await page.waitForLoadState("networkidle");
  const paths = await page.evaluate(() => [...new Set(performance.getEntriesByType("resource")
    .map(resource => resource.name).filter(url => url.includes("/_next/") && new URL(url).pathname.endsWith(".js")))]);
  expect(paths.length).toBeGreaterThan(0);
  let bytes = 0;
  for (const path of paths) bytes += gzipSync(await (await page.request.get(path)).body()).length;
  console.log(`Gallery initial JS (gzip): ${bytes} bytes`);
  expect(bytes).toBeLessThanOrEqual(170_000);
});
