import { expect, test } from "@playwright/test";
import { accounts, signInAs } from "./helpers";

const overflow = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("mobile smoke", () => {
  test("public pages are usable at phone width with no sideways scroll", async ({ page }) => {
    for (const path of ["/", "/discover", "/pricing"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      expect(await overflow(page), path).toBeLessThanOrEqual(1);
    }
    await page.goto("/discover");
    await page.locator("a.trend-item").first().click();
    await expect(page).toHaveURL(/\/campaigns\//);
    await expect(page.locator(".cdet-mobile-cta")).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
  });

  test("workspaces stack without horizontal overflow", async ({ page }) => {
    await signInAs(page.context(), accounts.creator);
    for (const path of ["/app", "/app/wallet", "/app/submissions"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await overflow(page), path).toBeLessThanOrEqual(1);
    }
  });

  test("the console works on a phone", async ({ page }) => {
    await signInAs(page.context(), accounts.admin);
    for (const path of ["/admin", "/admin/campaigns", "/admin/team"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await overflow(page), path).toBeLessThanOrEqual(1);
    }
    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(page.getByRole("dialog").getByRole("link", { name: "Payouts" })).toBeVisible();
  });
});
