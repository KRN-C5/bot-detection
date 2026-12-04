import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getEnv } from "../../packages/config/src/env.js";
import { prisma } from "../../packages/database/src/index.js";
import { newId } from "../../packages/utilities/src/ids.js";
import { createApp } from "../../apps/api/src/app.js";

const app = createApp(getEnv());
const roundId = newId("payoutRound");
const campaignId = "cmp_indie_0001";
const adminId = "usr_admin_demo_0001";

async function signIn(email: string) {
  const agent = request.agent(app);
  const login = await agent.post("/api/v1/auth/login").send({ email, password: "Demo#12345" });
  expect(login.status).toBe(200);
  return { agent, csrf: login.body.data.csrfToken as string, user: login.body.data.user };
}

beforeAll(async () => {
  await prisma.auditLog.deleteMany({ where: { targetId: roundId } });
  await prisma.payoutRound.deleteMany({ where: { id: roundId } });

  await prisma.payoutRound.create({
    data: {
      id: roundId,
      campaignId,
      roundNumber: 99,
      status: "POSTED",
      periodStart: new Date(),
      periodEnd: new Date(),
    },
  });
  await prisma.auditLog.create({
    data: {
      id: newId("auditLog"),
      actorType: "USER",
      actorId: adminId,
      action: "PAYOUT_ROUND_POSTED",
      targetType: "PAYOUT_ROUND",
      targetId: roundId,
    },
  });
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { targetId: roundId } });
  await prisma.payoutRound.deleteMany({ where: { id: roundId } });
  await prisma.$disconnect();
});

describe("maker-checker on payout release", () => {
  it("refuses release by the operator who posted the round", async () => {
    const { agent, csrf } = await signIn("admin@clipx.test");

    const response = await agent
      .post(`/api/v1/admin/payout-rounds/${roundId}/release`)
      .set("x-csrf-token", csrf)
      .send({});

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("MAKER_CHECKER_REQUIRED");

    const round = await prisma.payoutRound.findUniqueOrThrow({ where: { id: roundId } });
    expect(round.status).toBe("POSTED");
  });

  it("allows a finance operator with payout:release to release it", async () => {
    const { agent, csrf, user } = await signIn("finance@clipx.test");
    expect(user.permissions).toContain("payout:release");

    const response = await agent
      .post(`/api/v1/admin/payout-rounds/${roundId}/release`)
      .set("x-csrf-token", csrf)
      .send({});

    expect(response.status).toBe(200);

    const round = await prisma.payoutRound.findUniqueOrThrow({ where: { id: roundId } });
    expect(round.status).toBe("CLOSED");
  });

  it("denies release to a creator", async () => {
    const { agent, csrf } = await signIn("creator1@clipx.test");

    const response = await agent
      .post(`/api/v1/admin/payout-rounds/${roundId}/release`)
      .set("x-csrf-token", csrf)
      .send({});

    expect(response.status).toBe(403);
  });
});
