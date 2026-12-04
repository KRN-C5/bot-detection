import { expect, test } from "@playwright/test";
import { accounts, signInAs } from "./helpers";

/**
 * Connected accounts on the creator profile. Google's consent screen cannot be driven from a
 * test, so the hand-off is checked up to the request the browser makes to Google, and Google's
 * answer is replaced by a blank page. The callback, token storage and ownership rules are
 * covered in tests/integration/youtube-connect.test.ts.
 */

test.describe("connected accounts", () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page.context(), accounts.creator);
  });

  test("one row per platform, YouTube connectable, the rest marked as not built, and no placeholder panel", async ({ page }) => {
    await page.goto("/app/profile");
    const section = page.locator("#profile-accounts");
    await expect(section.getByRole("heading", { name: "Connected accounts" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Profile sections" }).getByRole("link", { name: "Connected accounts" })).toBeVisible();
    await expect(section.locator(".ca-platform .ca-name")).toHaveText(["YouTube", "Instagram", "TikTok", "Facebook", "X"]);
    await expect(section.getByRole("button", { name: "Connect YouTube" })).toBeEnabled();
    for (const name of ["Instagram", "TikTok", "Facebook", "X"]) {
      await expect(section.getByRole("button", { name: `Connect ${name}` })).toHaveCount(0);
      await expect(section.getByLabel(new RegExp(`^${name}: coming soon`))).toBeVisible();
    }
    await expect(page.getByText("Connecting a new account from Zesk is not available yet")).toHaveCount(0);
    await expect(page.getByText("Linked accounts")).toHaveCount(0);

    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    }
  });

  test("Connect sends the browser to Google with the registered callback, a read-only scope and PKCE", async ({ page }) => {
    let asked: URL | null = null;
    await page.route("https://accounts.google.com/**", (route) => {
      asked = new URL(route.request().url());
      return route.fulfill({ contentType: "text/html", body: "<title>stand-in</title>" });
    });
    await page.goto("/app/profile");
    await page.locator("#profile-accounts").getByRole("button", { name: "Connect YouTube" }).click();
    await page.waitForURL(/accounts\.google\.com/);
    expect(asked).not.toBeNull();
    const params = asked!.searchParams;
    expect(asked!.pathname).toBe("/o/oauth2/v2/auth");
    expect(params.get("redirect_uri")).toBe("http://localhost:4000/api/v1/social-accounts/youtube/callback");
    expect(params.get("scope")).toBe("https://www.googleapis.com/auth/youtube.readonly");
    expect(params.get("response_type")).toBe("code");
    expect(params.get("code_challenge_method")).toBe("S256");
    expect(params.get("state")!.length).toBeGreaterThan(30);
    expect(asked!.href).not.toMatch(/client_secret|GOCSPX/);
  });

  test("the outcome of the trip is reported once and removed from the address", async ({ page }) => {
    await page.goto("/app/profile?youtube=cancelled#profile-accounts");
    await expect(page.getByText("YouTube was not connected")).toBeVisible();
    await expect(page).toHaveURL(/\/app\/profile#profile-accounts$/);
    // An unknown word is ignored rather than shown.
    await page.goto("/app/profile?youtube=%3Cb%3Ehello#profile-accounts");
    await expect(page.locator("#profile-accounts .ca-platform").first()).toBeVisible();
    await expect(page.getByText("hello")).toHaveCount(0);
  });

  test("a forged callback changes nothing and is sent back to the profile with a fixed word", async ({ page }) => {
    // Asked without following the redirect: it points at APP_URL (localhost), while this run browses 127.0.0.1.
    const response = await page.context().request.get("http://localhost:4000/api/v1/social-accounts/youtube/callback?state=forged&code=forged", { maxRedirects: 0 });
    expect(response.status()).toBe(303);
    expect(response.headers()["location"]).toBe("http://localhost:3000/app/profile?youtube=expired#profile-accounts");
    await page.goto("/app/profile?youtube=expired#profile-accounts");
    await expect(page.getByText("That attempt expired")).toBeVisible();
    await expect(page.locator("#profile-accounts").getByRole("button", { name: "Connect YouTube" })).toBeEnabled();
  });

  test("a brand workspace has no connected accounts section and cannot start a connection", async ({ browser }) => {
    const context = await browser.newContext();
    await signInAs(context, accounts.brand);
    const page = await context.newPage();
    await page.goto("/app/profile");
    await expect(page.locator("#profile-signin")).toBeVisible();
    await expect(page.locator("#profile-accounts")).toHaveCount(0);
    const csrf = (await context.cookies()).find((cookie) => cookie.name === "clipx_csrf")?.value ?? "";
    const response = await context.request.post("/api/v1/social-accounts/youtube/connect", { headers: { "x-csrf-token": csrf }, data: {} });
    expect(response.status()).toBe(403);
    await context.close();
  });
  /**
   * The analytics drawer, with the API's answers replaced in the browser. This checks what the
   * page does with each answer; it says nothing about YouTube. The numbers are stand-ins.
   */
  test("analytics: asks for a separate read-only permission, then shows YouTube's numbers with their source and sync time", async ({ page }) => {
    const account = {
      id: "soc_stub", platform: "YOUTUBE", handle: "@standin", displayName: "Stand-in channel", avatarUrl: null, state: "connected",
      ownershipVerifiedAt: "2026-12-01T10:00:00.000Z", lastSyncedAt: "2026-12-03T10:00:00.000Z", subscriberCount: null, videoCount: 3,
      channelUrl: null, managed: true, analyticsAuthorized: false, analyticsSyncedAt: null,
    };
    const platforms = ["YOUTUBE", "INSTAGRAM", "TIKTOK", "FACEBOOK", "X"].map((platform) => ({ platform, status: platform === "YOUTUBE" ? "AVAILABLE" : "COMING_SOON" }));
    const values = { views: "1500", engagedViews: null, estimatedMinutesWatched: "2400", averageViewDuration: "96", likes: "120", comments: "14", shares: "9" };
    let authorized = false;
    let asked: URL | null = null;
    const ok = (data: unknown) => ({ contentType: "application/json", body: JSON.stringify({ success: true, data }) });
    await page.route("**/api/v1/me/social-accounts", (route) => route.fulfill(ok({ items: [{ ...account, analyticsAuthorized: authorized }], connect: { platforms }, videoStatistics: true, analytics: true })));
    await page.route("**/api/v1/social-accounts/soc_stub/analytics", (route) =>
      route.fulfill(
        ok(
          authorized
            ? {
                source: "YOUTUBE_ANALYTICS_API", authorized: true, status: "OK", lastSyncedAt: "2026-12-03T10:05:00.000Z", syncing: false,
                channel: { videoId: null, startDate: "2026-09-05", endDate: "2026-12-03", dataThrough: "2026-11-30", fetchedAt: "2026-12-03T10:05:00.000Z", totals: values, daily: [{ day: "2026-11-29", ...values }, { day: "2026-11-30", ...values }] },
                videos: [],
              }
            : { source: "YOUTUBE_ANALYTICS_API", authorized: false, status: null, lastSyncedAt: null, syncing: false, channel: null, videos: [] },
        ),
      ),
    );
    await page.route("**/api/v1/social-accounts/soc_stub/analytics/authorize", (route) =>
      route.fulfill(ok({ authorizationUrl: "https://accounts.google.com/o/oauth2/v2/auth?scope=stand-in", expiresAt: "2026-12-03T10:10:00.000Z" })),
    );
    await page.route("https://accounts.google.com/**", (route) => {
      asked = new URL(route.request().url());
      return route.fulfill({ contentType: "text/html", body: "<title>stand-in</title>" });
    });

    await page.goto("/app/profile");
    const section = page.locator("#profile-accounts");
    await section.getByRole("button", { name: "Actions for Stand-in channel" }).click();
    await page.getByRole("menuitem", { name: "Analytics" }).click();
    const drawer = page.getByRole("dialog", { name: "YouTube Analytics" });
    await expect(drawer.getByText("Zesk does not ask for revenue or advertising data")).toBeVisible();
    await expect(drawer.getByText("Campaign earnings still come only from verified views")).toBeVisible();
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/analytics-authorize-standin.png` });
    await drawer.getByRole("button", { name: "Authorize YouTube Analytics" }).click();
    await page.waitForURL(/accounts\.google\.com/);
    expect(asked).not.toBeNull();

    authorized = true;
    await page.goto("/app/profile?youtube=analytics_connected#profile-accounts");
    await expect(page.getByText("YouTube Analytics authorized")).toBeVisible();
    await section.getByRole("button", { name: "Actions for Stand-in channel" }).click();
    await page.getByRole("menuitem", { name: "Analytics" }).click();
    await expect(drawer.getByText(/Last synced/)).toBeVisible();
    await expect(drawer.getByText(/YouTube has data through/)).toBeVisible();
    const tiles = drawer.locator(".ca-an-tiles > div");
    await expect(tiles).toHaveCount(7);
    await expect(tiles.filter({ hasText: "Watch time" })).toContainText("40 h 0 min");
    await expect(tiles.filter({ hasText: "Avg. view duration" })).toContainText("1:36");
    // A metric YouTube did not return says so. It is never shown as 0.
    await expect(tiles.filter({ hasText: "Engaged views" })).toContainText("Not available");
    await expect(drawer.getByRole("table")).toContainText("Shares");
    await expect(drawer.getByText("Source: YouTube Analytics API, authorized by you. Not verified campaign views")).toBeVisible();
    await expect(drawer.getByText(/revenue|earned|payout/i)).toHaveCount(0);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/analytics-report-standin.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/analytics-report-standin-390.png` });
  });
});
