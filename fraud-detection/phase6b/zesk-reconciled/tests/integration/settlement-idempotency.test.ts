import "dotenv/config";
import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getEnv } from "../../packages/config/src/env.js";
import { prisma } from "../../packages/database/src/index.js";
import { createApp } from "../../apps/api/src/app.js";

const app = createApp(getEnv());

afterAll(async () => {
  await prisma.$disconnect();
});

async function signedInAdmin() {
  const agent = request.agent(app);
  const login = await agent
    .post("/api/v1/auth/login")
    .send({ email: "admin@clipx.test", password: "Demo#12345" });
  expect(login.status).toBe(200);
  return { agent, csrf: login.body.data.csrfToken as string };
}

describe("settlement idempotency", () => {
  it("returns the same payout round when settlement is requested twice", async () => {
    const { agent, csrf } = await signedInAdmin();

    const first = await agent
      .post("/api/v1/admin/campaigns/cmp_indie_0001/settle")
      .set("x-csrf-token", csrf)
      .send({});
    expect(first.status).toBe(200);

    const roundId = first.body.data.payoutRoundId as string;
    const allocationsBefore = await prisma.rewardAllocation.count({ where: { payoutRoundId: roundId } });
    const journalsBefore = await prisma.ledgerTransaction.count({
      where: { kind: "ALLOCATION", metadata: { path: ["campaignId"], equals: "cmp_indie_0001" } },
    });

    const second = await agent
      .post("/api/v1/admin/campaigns/cmp_indie_0001/settle")
      .set("x-csrf-token", csrf)
      .send({});
    expect(second.status).toBe(200);
    expect(second.body.data.payoutRoundId).toBe(roundId);
    expect(second.body.data.grossMinor).toBe(first.body.data.grossMinor);

    const allocationsAfter = await prisma.rewardAllocation.count({ where: { payoutRoundId: roundId } });
    const journalsAfter = await prisma.ledgerTransaction.count({
      where: { kind: "ALLOCATION", metadata: { path: ["campaignId"], equals: "cmp_indie_0001" } },
    });

    expect(allocationsAfter).toBe(allocationsBefore);
    expect(journalsAfter).toBe(journalsBefore);
  });

  it("rejects settlement from a creator session", async () => {
    const agent = request.agent(app);
    const login = await agent
      .post("/api/v1/auth/login")
      .send({ email: "creator1@clipx.test", password: "Demo#12345" });

    const response = await agent
      .post("/api/v1/admin/campaigns/cmp_indie_0001/settle")
      .set("x-csrf-token", login.body.data.csrfToken)
      .send({});

    expect(response.status).toBe(403);
  });
});
