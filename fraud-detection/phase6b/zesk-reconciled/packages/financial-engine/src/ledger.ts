import { DomainError } from "@clipx/contracts";
import type { Prisma } from "@clipx/database";
import { newId } from "@clipx/utilities";
import { ACCOUNT_META, type AccountCode } from "./accounts.js";

export type LedgerDirection = "DEBIT" | "CREDIT";

export interface JournalEntryInput {
  code: AccountCode | string;
  subledgerKey?: string;
  direction: LedgerDirection;
  amountMinor: bigint;
}

export interface PostJournalInput {
  kind:
    | "FUNDING"
    | "RESERVATION"
    | "ALLOCATION"
    | "FEE_RECOGNITION"
    | "SETTLEMENT"
    | "HOLD"
    | "HOLD_RELEASE"
    | "WITHDRAWAL_RESERVATION"
    | "PAYOUT_SUCCESS"
    | "PAYOUT_FAILURE"
    | "REFUND"
    | "CORRECTION"
    | "ADJUSTMENT";
  referenceType: string;
  referenceId: string;
  idempotencyKey: string;
  currency?: string;
  effectiveAt?: Date | undefined;
  createdBy: string;
  calculationVersion?: string | null | undefined;
  metadata?: Record<string, unknown>;
  entries: JournalEntryInput[];
}

export interface PostedJournal {
  transactionId: string;
  created: boolean;
  debits: bigint;
  credits: bigint;
}

const normalDebitClasses = new Set(["ASSET", "EXPENSE"]);

async function ensureAccount(
  tx: Prisma.TransactionClient,
  code: string,
  subledgerKey: string,
): Promise<{ id: string; class: string }> {
  const meta = ACCOUNT_META[code];
  if (!meta) throw new DomainError("INTERNAL_ERROR", `Unknown ledger account code ${code}`);

  const existing = await tx.ledgerAccount.findUnique({
    where: { code_subledgerKey: { code, subledgerKey } },
  });
  if (existing) return { id: existing.id, class: existing.class };

  const created = await tx.ledgerAccount.create({
    data: {
      id: newId("ledgerAccount"),
      code,
      name: meta.name,
      class: meta.class,
      subledgerKey,
    },
  });
  return { id: created.id, class: created.class };
}

export async function postJournal(
  tx: Prisma.TransactionClient,
  input: PostJournalInput,
): Promise<PostedJournal> {
  if (input.entries.length === 0) {
    throw new DomainError("INTERNAL_ERROR", "A journal needs at least two entries");
  }

  const debits = input.entries
    .filter((entry) => entry.direction === "DEBIT")
    .reduce((sum, entry) => sum + entry.amountMinor, 0n);
  const credits = input.entries
    .filter((entry) => entry.direction === "CREDIT")
    .reduce((sum, entry) => sum + entry.amountMinor, 0n);

  if (debits !== credits) {
    throw new DomainError("INTERNAL_ERROR", `Unbalanced journal: debits ${debits} credits ${credits}`);
  }

  for (const entry of input.entries) {
    if (entry.amountMinor <= 0n) {
      throw new DomainError("INTERNAL_ERROR", "Ledger entry amounts must be positive");
    }
  }

  const existing = await tx.ledgerTransaction.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
  });
  if (existing) {
    return { transactionId: existing.id, created: false, debits, credits };
  }

  const accounts = new Map<string, { id: string; class: string }>();
  for (const entry of input.entries) {
    const key = `${entry.code}:${entry.subledgerKey ?? ""}`;
    if (!accounts.has(key)) {
      accounts.set(key, await ensureAccount(tx, entry.code, entry.subledgerKey ?? ""));
    }
  }

  const transaction = await tx.ledgerTransaction.create({
    data: {
      id: newId("ledgerTransaction"),
      kind: input.kind,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      idempotencyKey: input.idempotencyKey,
      currency: input.currency ?? "INR",
      effectiveAt: input.effectiveAt ?? new Date(),
      createdBy: input.createdBy,
      calculationVersion: input.calculationVersion ?? null,
      metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
    },
  });

  for (const entry of input.entries) {
    const account = accounts.get(`${entry.code}:${entry.subledgerKey ?? ""}`);
    if (!account) throw new DomainError("INTERNAL_ERROR", "Ledger account was not prepared");

    await tx.ledgerEntry.create({
      data: {
        id: newId("ledgerEntry"),
        transactionId: transaction.id,
        accountId: account.id,
        direction: entry.direction,
        amountMinor: entry.amountMinor,
      },
    });

    const signed =
      entry.direction === "DEBIT"
        ? normalDebitClasses.has(account.class)
          ? entry.amountMinor
          : -entry.amountMinor
        : normalDebitClasses.has(account.class)
          ? -entry.amountMinor
          : entry.amountMinor;

    await tx.balanceProjection.upsert({
      where: { accountId: account.id },
      create: {
        accountId: account.id,
        debitTotal: entry.direction === "DEBIT" ? entry.amountMinor : 0n,
        creditTotal: entry.direction === "CREDIT" ? entry.amountMinor : 0n,
        balanceMinor: signed,
      },
      update: {
        debitTotal: { increment: entry.direction === "DEBIT" ? entry.amountMinor : 0n },
        creditTotal: { increment: entry.direction === "CREDIT" ? entry.amountMinor : 0n },
        balanceMinor: { increment: signed },
      },
    });
  }

  return { transactionId: transaction.id, created: true, debits, credits };
}

export async function getAccountBalanceMinor(
  db: Prisma.TransactionClient,
  code: string,
  subledgerKey = "",
): Promise<bigint> {
  const account = await db.ledgerAccount.findUnique({
    where: { code_subledgerKey: { code, subledgerKey } },
    include: { projection: true },
  });
  return account?.projection?.balanceMinor ?? 0n;
}

export async function assertBalanced(db: Prisma.TransactionClient): Promise<void> {
  const result = await db.$queryRaw<{ imbalance: bigint }[]>`
    select coalesce(sum(case when direction = 'DEBIT' then "amountMinor" else -"amountMinor" end), 0)::bigint as imbalance
    from ledger_entries
  `;
  const imbalance = result[0]?.imbalance ?? 0n;
  if (imbalance !== 0n) {
    throw new DomainError("INTERNAL_ERROR", `Ledger is unbalanced by ${imbalance} paise`);
  }
}
