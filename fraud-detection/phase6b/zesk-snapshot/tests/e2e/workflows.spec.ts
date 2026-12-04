import { expect, test } from "@playwright/test";
import { accounts, signInAs } from "./helpers";

const stamp = Date.now().toString(36);

test.describe("brand: new campaign", () => {
  test("guided creation validates each step, previews the card and publishes", async ({ page }) => {
    await signInAs(page.context(), accounts.brand);
    await page.goto("/brand/new");
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();

    // Step 1 will not advance without a name and a category.
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Give it a name creators will recognise.")).toBeVisible();
    const title = `Monsoon Run Club ${stamp}`;
    await page.getByLabel("Campaign name").fill(title);
    await page.getByRole("button", { name: "Category" }).click();
    await page.getByRole("combobox").fill("fit");
    await page.keyboard.press("Enter");
    await expect(page.locator(".wiz-preview").getByRole("heading", { name: title })).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 2: the content type list is the shared Zesk list, not a native select.
    await expect(page.getByRole("heading", { name: "What creators make" })).toBeVisible();
    await page.getByRole("combobox").first().click();
    await expect(page.getByRole("option", { name: /Clipping/ })).toBeVisible();
    await page.getByRole("option", { name: /Clipping/ }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 3: a cap below the minimum payout is refused before it reaches the server.
    await page.getByLabel("Max per post").fill("50");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText(/cap is below what a post earns/)).toBeVisible();
    await page.getByLabel("Max per post").fill("4000");
    await expect(page.getByText("₹55,000.00")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();

    await page.getByLabel("Brief").fill("Film a wet-weather run and say one honest thing about grip on a real route.");
    await page.getByRole("textbox", { name: "Requirement 1" }).fill("Shoes visible in the first 3 seconds");
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 5: unsafe links are refused.
    await page.getByRole("button", { name: "Add a link" }).click();
    await page.getByLabel("Resource 1 title").fill("Brand kit");
    await page.getByLabel("Resource 1 link").fill("http://insecure.example.com/kit");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Use a full https:// link.")).toBeVisible();
    await page.getByLabel("Resource 1 link").fill("https://drive.google.com/drive/folders/kit");
    await page.getByRole("button", { name: "Continue" }).click();

    // The draft survives a reload.
    await expect(page.getByRole("heading", { name: "Review and publish" })).toBeVisible();
    await expect(page.getByText("Draft saved")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Picked up where you left off.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Review and publish" })).toBeVisible();

    await page.getByRole("button", { name: "Publish" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("₹55,000.00");
    await dialog.getByRole("button", { name: "Publish" }).click();
    await expect(page).toHaveURL(/\/brand$/);
    await expect(page.getByText(title).first()).toBeVisible();
  });
});

test.describe("admin: team and custom roles", () => {
  test("owner builds a role, invites by email, and the invitee gets only that access", async ({ page, browser }) => {
    await signInAs(page.context(), "owner@clipx.test");
    await page.goto("/admin/team");
    await page.getByRole("radio", { name: /Roles/ }).click();
    await expect(page.getByRole("button", { name: /Super Admin/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Analytics Viewer/ })).toBeVisible();

    const roleName = `Verifier ${stamp}`;
    await page.getByRole("button", { name: "New role" }).click();
    const drawer = page.getByRole("dialog");
    await drawer.getByLabel("Name").fill(roleName);
    await drawer.getByRole("checkbox", { name: "Submissions: Record verification" }).click();
    // Ticking an action switches the area's View on with it.
    await expect(drawer.getByRole("checkbox", { name: "Submissions: See submissions" })).toBeChecked();
    await drawer.getByRole("button", { name: "Create role" }).click();
    await expect(page.getByRole("button", { name: new RegExp(roleName) })).toBeVisible();

    const email = `verifier.${stamp}@clipx.test`;
    await page.getByRole("button", { name: "Invite" }).click();
    const invite = page.getByRole("dialog");
    await invite.getByLabel("Work email").fill(email);
    await invite.locator(".os-select").click();
    await page.getByRole("option", { name: new RegExp(roleName) }).click();
    await invite.getByRole("button", { name: "Create invitation" }).click();
    const link = await page.getByRole("dialog").locator("code").innerText();
    expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{40,}$/);

    const guest = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
    const guestPage = await guest.newPage();
    await guestPage.goto(new URL(link).pathname);
    await expect(guestPage.getByRole("heading", { name: "Join the Zesk team" })).toBeVisible();
    await expect(guestPage.getByText(roleName)).toBeVisible();
    await guestPage.getByLabel("Your name").fill("Vera Verifier");
    await guestPage.getByLabel("Create a password").fill("Correct-Horse-9!");
    await guestPage.getByRole("button", { name: "Accept and continue" }).click();
    await expect(guestPage).toHaveURL(/\/admin$/);

    const nav = guestPage.getByRole("navigation", { name: "Main" }).first();
    await expect(nav.getByRole("link", { name: "Submissions" })).toBeVisible();
    for (const hidden of ["Campaigns", "Creators", "Brands", "Payouts", "Ledger", "Team", "Settings", "Audit log"]) {
      await expect(nav.getByRole("link", { name: hidden, exact: true })).toHaveCount(0);
    }
    await guestPage.goto("/admin/payouts");
    await expect(guestPage.getByText("Your role does not include this area")).toBeVisible();

    // The link is single use.
    await guestPage.context().clearCookies();
    await guestPage.goto(new URL(link).pathname);
    await expect(guestPage.getByRole("heading", { name: "This invitation is not valid" })).toBeVisible();
    await guest.close();
  });
});
