import { expect, test } from "@playwright/test";
import { accounts, signInAs } from "./helpers";
import { createWorkspaceFixture, disconnect, removeWorkspaceFixture } from "./workspace-fixture";

let fixture: { id: string; campaignTitle: string };
test.beforeAll(async () => {
  fixture = await createWorkspaceFixture("phone");
});
test.afterAll(async () => {
  await removeWorkspaceFixture(fixture.id);
  await disconnect();
});

const overflow = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("the workspace stacks on a phone without sideways scrolling, for creator and brand", async ({ page, context }) => {
  await signInAs(context, accounts.creator);
  for (const tab of ["", "?tab=analytics", "?tab=engagement", "?tab=history"]) {
    await page.goto(`/app/submissions/${fixture.id}${tab}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await overflow(page), `creator ${tab}`).toBeLessThanOrEqual(1);
  }
  await context.clearCookies();
  await signInAs(context, accounts.brand);
  await page.goto(`/brand/review/${fixture.id}`);
  const panel = page.getByRole("complementary", { name: "Verification and review" });
  await expect(panel).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(1);
  // Stacked order: video, then content, then review. The decision stays reachable.
  const order = await page.evaluate(() => [".ws-video", ".ws-main", ".ws-side"].map((selector) => document.querySelector(selector)!.getBoundingClientRect().top));
  expect(order[0]!).toBeLessThan(order[1]!);
  expect(order[1]!).toBeLessThan(order[2]!);
  const approve = panel.getByRole("button", { name: "Approve" });
  await approve.scrollIntoViewIfNeeded();
  const box = await approve.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(40);
});
