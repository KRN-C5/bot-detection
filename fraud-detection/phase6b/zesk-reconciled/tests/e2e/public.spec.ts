import { expect, test } from "@playwright/test";

test.describe("public marketplace", () => {
  test("home states the proposition, both ways in, and the sandbox boundary", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Attention has value." })).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: "Explore campaigns" })).toHaveAttribute("href", "/discover");
    await expect(page.getByRole("main").getByRole("link", { name: "Launch a campaign" }).first()).toHaveAttribute("href", "/register?role=brand");
    await expect(page.getByText(/No real money moves/).first()).toBeVisible();
    // Nothing promises income: every performance figure on the page is marked as an example.
    await expect(page.getByText("Example", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/guaranteed|you could earn|earn up to/i)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /pause animation/i })).toHaveCount(0);
  });

  test("resources is a searchable library with no calculators", async ({ page }) => {
    await page.goto("/pricing");
    await expect(page.getByRole("heading", { name: "Resources", level: 1 })).toBeVisible();
    await expect(page.getByText(/worked example/i)).toHaveCount(0);
    await page.getByRole("searchbox", { name: "Search guides" }).fill("verified");
    await page.getByRole("button", { name: /How views are verified/ }).click();
    await expect(page.getByRole("dialog")).toContainText("Platform APIs are not connected yet");
  });

  test("discover shows the weekly top 15 and a paged catalog", async ({ page }) => {
    await page.goto("/discover");
    await expect(page.getByRole("heading", { name: "Discover", exact: true })).toBeVisible();
    const trending = page.getByRole("group", { name: "Trending this week" });
    await expect(trending.locator("a.trend-item")).toHaveCount(15);
    await expect(page.getByRole("heading", { name: "Recently launched" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ending soon" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "High paying" })).toBeVisible();

    const grid = page.locator(".cgrid a.ccard");
    await expect(grid).toHaveCount(30);
    // A card shows its terms, never a projected payout.
    await expect(page.getByText(/^Est\./)).toHaveCount(0);
    await page.getByRole("button", { name: /Show more/ }).click();
    await expect(grid).toHaveCount(60);
  });

  test("search, category and platform filters live in the URL", async ({ page }) => {
    await page.goto("/discover");
    await page.getByRole("searchbox", { name: "Search campaigns" }).fill("monsoon");
    await expect(page).toHaveURL(/search=monsoon/);
    await expect(page.getByRole("link", { name: /The Monsoon Reset/i }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Trending this week" })).toHaveCount(0);

    await page.getByRole("button", { name: "Reset" }).click();
    await page.getByRole("navigation", { name: "Categories" }).getByRole("button", { name: /^Gaming/ }).click();
    await expect(page).toHaveURL(/category=Gaming/);
    await expect(page.getByRole("heading", { name: "Results" })).toBeVisible();

    await page.getByRole("combobox", { name: "Sort campaigns" }).click();
    await page.getByRole("option", { name: "Highest rate per 1K views" }).click();
    await expect(page).toHaveURL(/sort=rate/);
  });

  test("campaign page shows terms, budget, leaderboard and analytics, and no estimator", async ({ page }) => {
    await page.goto("/discover");
    await page.getByRole("group", { name: "Trending this week" }).locator("a.trend-item").first().click();
    await expect(page).toHaveURL(/\/campaigns\//);
    for (const term of ["Rate", "Min payout", "Max payout", "Budget", "Closes"]) {
      await expect(page.locator(".facts dt", { hasText: term }).first()).toBeVisible();
    }
    await expect(page.getByRole("heading", { name: "Budget", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Earned by platform" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Reference materials" })).toBeVisible();
    await expect(page.getByRole("img", { name: "First place" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Analytics" })).toBeVisible();
    await expect(page.getByText(/Estimate your payout/i)).toHaveCount(0);
    await expect(page.getByRole("slider")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Sign in to (join|apply)/i })).toBeVisible();

    // Member-only materials are listed but locked for visitors.
    const locked = page.locator(".res-locked");
    if ((await locked.count()) > 0) await expect(locked.first()).not.toHaveAttribute("href", /.+/);

    await page.getByRole("radio", { name: "7D" }).click();
    await expect(page.getByText(/Views, last 7d/)).toBeVisible();
  });

  test("unknown campaign returns the branded 404", async ({ page }) => {
    const response = await page.goto("/campaigns/this-campaign-does-not-exist");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: /isn.t in the ledger/i }).first()).toBeVisible();
  });
});
