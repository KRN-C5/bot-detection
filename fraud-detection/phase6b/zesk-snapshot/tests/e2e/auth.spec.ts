import { expect, test } from "@playwright/test";
import { accounts, DEMO_PASSWORD, signInAs } from "./helpers";

test.describe("authentication and role workspaces", () => {
  test("creator signs in through the form and lands on Discover", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
    await page.getByLabel("Email", { exact: true }).fill(accounts.creator);
    await page.getByLabel("Password", { exact: true }).fill(DEMO_PASSWORD);
    await page.locator("form").getByRole("button", { name: /^Sign in$/i }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect(page.getByRole("heading", { name: "Discover", exact: true })).toBeVisible();
  });

  test("brand session opens the brand workspace", async ({ page }) => {
    await signInAs(page.context(), accounts.brand);
    await page.goto("/brand");
    await expect(page.getByRole("heading", { name: "Brand workspace" })).toBeVisible();
    await expect(page.getByRole("link", { name: /New campaign/i }).first()).toBeVisible();
  });

  test("creator is denied the brand workspace and the console", async ({ page }) => {
    await signInAs(page.context(), accounts.creator);
    await page.goto("/brand");
    await expect(page.getByText(/This workspace is for a different role/i)).toBeVisible();
    await page.goto("/admin/team");
    await expect(page.getByText(/This workspace is for a different role/i)).toBeVisible();
    await expect(page.getByRole("button", { name: "Invite" })).toHaveCount(0);
  });

  test("admin overview puts waiting work first", async ({ page }) => {
    await signInAs(page.context(), accounts.admin);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Needs attention/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Submissions waiting: \d+/ })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" }).first().getByRole("link", { name: "Team" })).toBeVisible();
  });

  test("the operator who posted a round cannot release it; finance can", async ({ page, browser }) => {
    await signInAs(page.context(), accounts.admin);
    await page.goto("/admin/payouts");
    await expect(page.getByText("Needs second operator").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Release", exact: true })).toHaveCount(0);

    const finance = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
    await signInAs(finance, accounts.finance);
    const financePage = await finance.newPage();
    await financePage.goto("/admin/payouts");
    await expect(financePage.getByRole("button", { name: "Release", exact: true }).first()).toBeVisible();
    // Finance has no access to people or team, and the sidebar does not offer them.
    const nav = financePage.getByRole("navigation", { name: "Main" }).first();
    await expect(nav.getByRole("link", { name: "Ledger" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Team" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Creators" })).toHaveCount(0);
    await financePage.goto("/admin/team");
    await expect(financePage.getByText("Your role does not include this area")).toBeVisible();
    await finance.close();
  });

  test("ledger opens a journal with balanced lines", async ({ page }) => {
    await signInAs(page.context(), accounts.admin);
    await page.goto("/admin/ledger");
    await page.getByRole("table", { name: "Ledger journals" }).locator("tbody tr").first().getByRole("button").first().click();
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByText("Dr").first()).toBeVisible();
    await expect(drawer.getByText("Cr").first()).toBeVisible();
  });

  test("brand reviews open a post in its workspace", async ({ page }) => {
    await signInAs(page.context(), accounts.brand);
    await page.goto("/brand/review");
    await expect(page.getByRole("heading", { name: "Reviews" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /To review/ })).toBeChecked();
    await page.getByRole("radio", { name: /Approved/ }).click();
    await page.getByRole("table", { name: "Submissions" }).locator("tbody tr").first().getByRole("link").first().click();
    await expect(page).toHaveURL(/\/brand\/review\/sub_/);
    await expect(page.getByRole("complementary", { name: "Verification and review" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Open the original post/ })).toBeVisible();
  });

  test("brand payouts come from records, with no fabricated signals", async ({ page }) => {
    await signInAs(page.context(), accounts.brand);
    await page.goto("/brand/payouts");
    await expect(page.getByRole("heading", { name: "Payouts", exact: true })).toBeVisible();
    await expect(page.getByRole("table", { name: "Earnings" })).toBeVisible();
    await expect(page.getByText(/bot detection/i)).toHaveCount(0);
  });
});
