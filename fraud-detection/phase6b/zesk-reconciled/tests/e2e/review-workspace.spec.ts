import { expect, test } from "@playwright/test";
import { accounts, signInAs } from "./helpers";
import { createWorkspaceFixture, disconnect, foreignSubmissionId, removeWorkspaceFixture } from "./workspace-fixture";

let fixture: { id: string; campaignTitle: string };
let foreignId = "";

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  fixture = await createWorkspaceFixture("desk");
  foreignId = await foreignSubmissionId();
});
test.afterAll(async () => {
  await removeWorkspaceFixture(fixture.id);
  await disconnect();
});

test("brand opens a post from the queue: Overview first, checks on the right, no player loaded", async ({ page, context }) => {
  await signInAs(context, accounts.brand);
  const frames: string[] = [];
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() !== page.mainFrame()) frames.push(request.url());
  });
  await page.goto("/brand/review");
  await page.locator(`a[href="/brand/review/${fixture.id}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/brand/review/${fixture.id}$`));
  await expect(page.getByRole("heading", { level: 1, name: fixture.campaignTitle })).toBeVisible();

  // Overview is the default section.
  await expect(page.getByRole("radio", { name: "Overview" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Verification" })).toBeVisible();

  // The verification panel sits beside the content, with every check listed.
  const panel = page.getByRole("complementary", { name: "Verification and review" });
  await expect(panel).toBeVisible();
  await expect(panel.locator(".ws-check")).toHaveCount(16);
  await expect(panel.getByText(/Low risk|Moderate risk|High risk|Not enough data|Manual review/)).toBeVisible();
  await expect(panel.getByRole("button", { name: "Approve" })).toBeEnabled();

  // A placeholder link: a clear fallback with a way out, never an empty frame.
  await expect(page.getByText("Demo post", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /View original/ })).toHaveAttribute("href", /youtube\.com\/watch/);
  expect(await page.locator("iframe").count()).toBe(0);
  expect(frames).toEqual([]);

  // Measured and unmeasured numbers are told apart.
  const tiles = page.locator(".ws-tiles .ws-tile");
  await expect(tiles.first()).toContainText("13K");
  await expect(tiles.filter({ hasText: "Comments" })).toContainText("Not available");
  await expect(tiles.filter({ hasText: "Engagement" })).toContainText("5%");
});

test("sections switch by keyboard, keep their place in the URL, and charts carry a text alternative", async ({ page, context }) => {
  await signInAs(context, accounts.brand);
  await page.goto(`/brand/review/${fixture.id}`);
  await page.getByRole("radio", { name: "Overview" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/tab=analytics/);
  await expect(page.getByRole("img", { name: /Verified views rose from 4,000 to 13,000 across 4 readings/ })).toBeVisible();
  await expect(page.locator("table.sr-only").first().locator("tr")).toHaveCount(4);
  // Only ranges the stored readings cover are offered.
  const ranges = page.getByRole("radiogroup", { name: "Time range" });
  await expect(ranges.getByRole("radio", { name: "7 days" })).toBeVisible();
  await expect(ranges.getByRole("radio", { name: "30 days" })).toHaveCount(0);
  // Platform analytics that are not connected are named as unavailable, not drawn as zero.
  await expect(page.getByText("Watch time")).toBeVisible();

  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/tab=engagement/);
  await expect(page.getByText("Counted: likes.")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("radio", { name: "Engagement" })).toHaveAttribute("aria-checked", "true");
});

test("hold blocks approval until released, and each step asks for what it needs", async ({ page, context }) => {
  await signInAs(context, accounts.brand);
  await page.goto(`/brand/review/${fixture.id}`);
  const panel = page.getByRole("complementary", { name: "Verification and review" });

  await panel.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Hold for review" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Hold" })).toBeDisabled();
  await dialog.getByRole("textbox").fill("Waiting on the raw file");
  await dialog.getByRole("button", { name: "Hold" }).click();
  await expect(panel.locator(".ws-callout-title", { hasText: "On hold" })).toBeVisible();
  await expect(panel.getByText("Waiting on the raw file").first()).toBeVisible();
  await expect(panel.getByRole("button", { name: "Approve" })).toBeDisabled();
  await expect(panel.locator(".ws-risk")).toHaveText("Manual review");

  await panel.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Release hold" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Release" }).click();
  await expect(panel.getByRole("button", { name: "Approve" })).toBeEnabled();
});

test("a question reaches the creator, whose view carries no verification data at all", async ({ page, context, browser }) => {
  await signInAs(context, accounts.brand);
  await page.goto(`/brand/review/${fixture.id}`);
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Ask the creator" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Which second shows the product?");
  await page.getByRole("dialog").getByRole("button", { name: "Send question" }).click();
  await expect(page.getByText("Waiting for the creator")).toBeVisible();

  const creatorContext = await browser.newContext();
  await signInAs(creatorContext, accounts.creator);
  const creatorPage = await creatorContext.newPage();
  const payload = creatorPage.waitForResponse((response) => response.url().includes(`/submissions/${fixture.id}/workspace`));
  await creatorPage.goto(`/app/submissions/${fixture.id}`);
  const json = (await (await payload).json()) as { data: Record<string, unknown> };
  // Not hidden by the page: absent from the response.
  expect(Object.keys(json.data)).not.toContain("verification");
  expect(Object.keys(json.data)).not.toContain("investigation");
  const body = JSON.stringify(json);
  for (const leaked of ['"classification"', '"checks"', '"holdReason"', '"signals"', "Waiting on the raw file"]) expect(body, leaked).not.toContain(leaked);

  await expect(creatorPage.locator(".ws-meta").getByText("Needs attention")).toBeVisible();
  await expect(creatorPage.getByRole("radio", { name: "Verification" })).toHaveCount(0);
  await expect(creatorPage.getByRole("complementary", { name: "Verification and review" })).toHaveCount(0);
  await expect(creatorPage.locator(".ws-thread").getByText("Which second shows the product?")).toBeVisible();
  await creatorPage.getByRole("textbox", { name: "Your reply" }).fill("At 0:04, on the desk.");
  await creatorPage.getByRole("button", { name: "Send reply" }).click();
  await expect(creatorPage.locator(".ws-meta").getByText("Needs attention")).toHaveCount(0);
  await creatorContext.close();

  await page.reload();
  await expect(page.locator(".ws-thread").getByText("At 0:04, on the desk.")).toBeVisible();
  await expect(page.getByText("Question answered")).toBeVisible();
});

test("posts outside your reach do not open, whichever portal's address is used", async ({ page, context }) => {
  await signInAs(context, accounts.brand);
  await page.goto(`/brand/review/${foreignId}`);
  await expect(page.getByText("This submission is not available to you")).toBeVisible();
  await page.goto(`/admin/submissions/${fixture.id}`);
  // The page shell may render, but the brand is still only a brand to the server.
  await expect(page.getByRole("radio", { name: "Verification" })).toBeVisible();
  await expect(page.getByText("Audit trail")).toHaveCount(0);
});

test("admin sees the investigation; rejecting needs a note and tells the creator why", async ({ page, context, browser }) => {
  await signInAs(context, accounts.admin);
  await page.goto(`/admin/submissions/${fixture.id}?tab=verification`);
  await expect(page.getByRole("heading", { name: "Assessment history" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Audit trail" })).toBeVisible();
  await expect(page.getByText("Held").first()).toBeVisible();

  const panel = page.getByRole("complementary", { name: "Verification and review" });
  await panel.getByRole("button", { name: "Reject" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Reject" })).toBeDisabled();
  await dialog.getByRole("textbox", { name: "Note for the creator" }).fill("The product is not visible in the first three seconds.");
  await dialog.getByRole("button", { name: "Reject" }).click();
  await expect(page.locator(".ws-meta").getByText("Rejected")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Approve" })).toHaveCount(0);

  const creatorContext = await browser.newContext();
  await signInAs(creatorContext, accounts.creator);
  const creatorPage = await creatorContext.newPage();
  await creatorPage.goto(`/app/submissions/${fixture.id}`);
  await expect(creatorPage.locator(".ws-callout").getByText("The product is not visible in the first three seconds.")).toBeVisible();
  await expect(creatorPage.locator(".ws-callout-title")).toContainText("Off brief");
  await creatorPage.goto(`/app/submissions/${fixture.id}?tab=history`);
  await expect(creatorPage.locator(".ws-timeline li")).toHaveCount(5);
  await creatorContext.close();
});
