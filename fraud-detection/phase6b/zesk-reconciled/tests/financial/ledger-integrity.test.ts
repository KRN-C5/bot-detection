import "dotenv/config";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../../packages/database/src/index.js";
import { assertBalanced } from "../../packages/financial-engine/src/ledger.js";

afterAll(async () => {
  await prisma.$disconnect();
});

describe("ledger integrity", () => {
  it("has a globally balanced ledger", async () => {
    await expect(assertBalanced(prisma)).resolves.toBeUndefined();
  });

  it("every journal has at least two positive entries and nets to zero", async () => {
    const transactions = await prisma.ledgerTransaction.findMany({
      include: { entries: true },
    });

    expect(transactions.length).toBeGreaterThan(0);

    for (const transaction of transactions) {
      expect(transaction.entries.length, transaction.id).toBeGreaterThanOrEqual(2);

      let debits = 0n;
      let credits = 0n;
      for (const entry of transaction.entries) {
        expect(entry.amountMinor, `${transaction.id} entry ${entry.id}`).toBeGreaterThan(0n);
        if (entry.direction === "DEBIT") debits += entry.amountMinor;
        else credits += entry.amountMinor;
      }

      expect(debits, `${transaction.id} debits must equal credits`).toBe(credits);
    }
  });

  it("balance projections equal the sum of posted entries", async () => {
    const accounts = await prisma.ledgerAccount.findMany({
      include: { projection: true, entries: true },
    });

    expect(accounts.length).toBeGreaterThan(0);

    for (const account of accounts) {
      let debits = 0n;
      let credits = 0n;
      for (const entry of account.entries) {
        if (entry.direction === "DEBIT") debits += entry.amountMinor;
        else credits += entry.amountMinor;
      }

      if (!account.projection) {
        expect(debits + credits, `${account.code}:${account.subledgerKey} has entries but no projection`).toBe(0n);
        continue;
      }

      expect(account.projection.debitTotal, `${account.code} debit total`).toBe(debits);
      expect(account.projection.creditTotal, `${account.code} credit total`).toBe(credits);
    }
  });

  it("keeps journal idempotency keys unique", async () => {
    const duplicates = await prisma.$queryRaw<{ idempotencyKey: string; count: bigint }[]>`
      SELECT "idempotencyKey", count(*)::bigint AS count
      FROM ledger_transactions
      GROUP BY "idempotencyKey"
      HAVING count(*) > 1
    `;
    expect(duplicates).toEqual([]);
  });

  it("links every reward allocation to a posted journal", async () => {
    const allocations = await prisma.rewardAllocation.findMany({
      include: { ledgerTransaction: { include: { entries: true } } },
    });

    expect(allocations.length).toBeGreaterThan(0);

    for (const allocation of allocations) {
      expect(allocation.ledgerTransactionId, allocation.id).toBeTruthy();
      expect(allocation.ledgerTransaction.id).toBe(allocation.ledgerTransactionId);
      expect(allocation.ledgerTransaction.entries.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("never lets a creator's available balance go negative", async () => {
    const projections = await prisma.balanceProjection.findMany({
      where: { account: { code: "2120" } },
      include: { account: true },
    });

    for (const projection of projections) {
      expect(
        projection.balanceMinor,
        `creator ${projection.account.subledgerKey} available balance`,
      ).toBeGreaterThanOrEqual(0n);
    }
  });

  it("posts one settlement journal per payout round and creator", async () => {
    const rounds = await prisma.payoutRound.findMany({
      where: { status: "CLOSED" },
      include: { allocations: { include: { calculation: { include: { submission: true } } } } },
    });

    for (const round of rounds) {
      const creators = new Set(round.allocations.map((allocation) => allocation.calculation.submission.creatorId));
      const settlements = await prisma.ledgerTransaction.findMany({
        where: { kind: "SETTLEMENT", referenceType: "SETTLEMENT", referenceId: { startsWith: `${round.id}:` } },
      });
      expect(settlements.length, `${round.id} settlement journals`).toBe(creators.size);
      const keys = settlements.map((settlement) => settlement.idempotencyKey);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});
