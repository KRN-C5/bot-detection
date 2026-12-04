import { expect, test } from "@playwright/test";
import { accounts, signInAs } from "./helpers";

test.describe("creator wallet", () => {
  test("wallet shows the balance, a withdraw action and the sandbox boundary", async ({ page }) => {
    await signInAs(page.context(), accounts.creator);
    await page.goto("/app/wallet");
    await expect(page.getByRole("heading", { name: "Wallet", exact: true })).toBeVisible();
    await expect(page.getByText(/₹[\d,]+\.\d{2}/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Withdraw/ }).first()).toBeVisible();
    await expect(page.getByText(/sandbox/i).first()).toBeVisible();
  });
});
