import { expect, test } from "@playwright/test";
import { accounts, signInAs } from "./helpers";

/**
 * The sign-in and registration pages. Google's own account chooser cannot be driven from a
 * test, so these cover what ZESK renders around it; the token handling is covered in
 * tests/integration/google-auth.test.ts.
 */

const WIDTHS = [390, 768, 1024, 1440, 1920];

test.describe("sign-in and registration pages", () => {
  for (const path of ["/login", "/register"]) {
    test(`${path} puts Google above the form at every width`, async ({ page }) => {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        const google = page.locator(".google-block");
        const divider = page.getByRole("separator");
        const form = page.locator(".auth-stack form");
        await expect(google).toBeVisible();
        await expect(divider).toHaveText("or");

        const [googleBox, dividerBox, formBox] = await Promise.all([google.boundingBox(), divider.boundingBox(), form.boundingBox()]);
        expect(googleBox!.y).toBeLessThan(dividerBox!.y);
        expect(dividerBox!.y).toBeLessThan(formBox!.y);
        // The button lines up with the fields beneath it.
        expect(Math.abs(googleBox!.width - formBox!.width)).toBeLessThanOrEqual(1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
      }
    });
  }

  test("registration asks for Creator or Brand and nothing else", async ({ page }) => {
    await page.goto("/register");
    const roles = page.getByRole("group", { name: "I'm joining as" }).getByRole("button");
    await expect(roles).toHaveCount(2);
    await expect(roles.nth(0)).toContainText("Creator");
    await expect(roles.nth(1)).toContainText("Brand");
    await expect(page.getByText(/admin|employee/i)).toHaveCount(0);
  });

  test("demo shortcuts disappear when the server does not offer them", async ({ page }) => {
    await page.route("**/api/v1/auth/config", (route) =>
      route.fulfill({ json: { success: true, data: { google: { enabled: false, clientId: null, explainWhenDisabled: false }, demo: null } } }),
    );
    await page.goto("/login");
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    await expect(page.locator(".auth-demo")).toHaveCount(0);
    await expect(page.getByText("Demo#12345")).toHaveCount(0);
    await expect(page.getByText(/clipx\.test/)).toHaveCount(0);
    // Production hides a button it cannot offer.
    await expect(page.locator(".google-block")).toHaveCount(0);
  });

  test("the page source carries no demo credentials", async ({ request }) => {
    const html = await (await request.get("/login")).text();
    expect(html).not.toContain("Demo#12345");
    expect(html).not.toContain("admin@clipx.test");
  });

  test("a wrong password is reported in place", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill("nobody@example.test");
    await page.getByLabel("Password", { exact: true }).fill("wrong-password");
    await page.locator("form").getByRole("button", { name: /^Sign in$/ }).click();
    await expect(page.locator(".auth-alert")).toHaveText("Email or password is incorrect.");
  });

  test("profile lists sign-in methods and keeps Google apart from YouTube", async ({ page }) => {
    await signInAs(page.context(), accounts.creator);
    await page.goto("/app/profile");
    const section = page.locator("#profile-signin");
    await expect(section.getByRole("heading", { name: "Sign-in methods" })).toBeVisible();
    await expect(section.getByText("Linking Google does not connect a YouTube channel.")).toBeVisible();
    await expect(section.getByRole("button", { name: "Change password" })).toBeVisible();

    await section.getByRole("button", { name: "Change password" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Current password")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Change password" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(section.getByRole("button", { name: "Change password" })).toBeFocused();
  });
});
