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

async function signedInCreator() {
  const agent = request.agent(app);
  const login = await agent
    .post("/api/v1/auth/login")
    .send({ email: "creator1@clipx.test", password: "Demo#12345" });
  expect(login.status).toBe(200);
  return { agent, csrf: login.body.data.csrfToken as string };
}

describe("withdrawal idempotency", () => {
  it("debits the wallet exactly once when the same idempotency key is replayed", async () => {
    const { agent, csrf } = await signedInCreator();
    const run = Date.now().toString().slice(-10);

    const account = await agent
      .post("/api/v1/payout-accounts")
      .set("x-csrf-token", csrf)
      .send({
        accountHolderName: "Priya Sharma",
        accountNumber: `9${run}01`,
        ifsc: "HDFC0001234",
        accountType: "SAVINGS",
      });
    expect(account.status).toBe(201);

    const before = await agent.get("/api/v1/wallet");
    expect(before.status).toBe(200);
    const beforeAvailable = BigInt(before.body.data.availableMinor);

    const key = `test-withdrawal-${run}`;
    const amountMinor = "10000";

    const first = await agent
      .post("/api/v1/withdrawals")
      .set("x-csrf-token", csrf)
      .set("Idempotency-Key", key)
      .send({ amountMinor, payoutAccountId: account.body.data.account.id });
    expect(first.status).toBe(201);
    expect(first.body.data.withdrawal.status).toBe("SUCCEEDED");
    expect(first.body.data.withdrawal.sandbox).toBe(true);

    const second = await agent
      .post("/api/v1/withdrawals")
      .set("x-csrf-token", csrf)
      .set("Idempotency-Key", key)
      .send({ amountMinor, payoutAccountId: account.body.data.account.id });

    expect(second.body.data.withdrawal.id).toBe(first.body.data.withdrawal.id);
    expect(second.body.meta.requestId).toBe(first.body.meta.requestId);

    const after = await agent.get("/api/v1/wallet");
    expect(BigInt(after.body.data.availableMinor)).toBe(beforeAvailable - BigInt(amountMinor));

    const journals = await prisma.ledgerTransaction.findMany({
      where: { kind: "WITHDRAWAL_RESERVATION", referenceId: first.body.data.withdrawal.id },
    });
    expect(journals).toHaveLength(1);
  });

  it("rejects a withdrawal above the available balance", async () => {
    const { agent, csrf } = await signedInCreator();
    const run = Date.now().toString().slice(-10);

    const account = await agent
      .post("/api/v1/payout-accounts")
      .set("x-csrf-token", csrf)
      .send({
        accountHolderName: "Priya Sharma",
        accountNumber: `8${run}01`,
        ifsc: "HDFC0001234",
        accountType: "SAVINGS",
      });
    expect(account.status).toBe(201);

    const wallet = await agent.get("/api/v1/wallet");
    const tooMuch = (BigInt(wallet.body.data.availableMinor) + 100_000n).toString();

    const response = await agent
      .post("/api/v1/withdrawals")
      .set("x-csrf-token", csrf)
      .set("Idempotency-Key", `overdraw-${run}`)
      .send({ amountMinor: tooMuch, payoutAccountId: account.body.data.account.id });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("INSUFFICIENT_AVAILABLE_BALANCE");
  });
});
