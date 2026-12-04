import { Router } from "express";
import {
  payoutAccountSchema,
  withdrawalCreateSchema,
  withdrawalQuoteSchema,
  DomainError,
} from "@clipx/contracts";
import type { Env } from "@clipx/config";
import { prisma } from "@clipx/database";
import {
  buildPayoutTimeline,
  getAccountBalanceMinor,
  postPayoutSuccess,
  postWithdrawalReservation,
  reconcilePayoutTimeline,
  type PayoutTimeline,
  type TimelineItem,
} from "@clipx/financial-engine";
import { encryptSecret } from "@clipx/integrations";
import { maskAccount, newId } from "@clipx/utilities";
import { asyncRoute, requireAuth, requirePermission } from "../http/context.js";
import { idempotency, sendData } from "../http/errors.js";

const CREATOR_CODES = ["2100", "2110", "2120", "2130"];

function compact(minor: bigint): string {
  return minor.toString();
}

function parseDay(value: unknown, end: boolean): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  // Days are India Standard Time, matching how dates are shown to creators.
  const start = Date.parse(`${value}T00:00:00.000+05:30`);
  if (Number.isNaN(start)) return null;
  return new Date(end ? start + 86_400_000 - 1 : start);
}

function serializeItem(item: TimelineItem) {
  return {
    id: item.id,
    stage: item.stage,
    state: item.state,
    amountMinor: item.amountMinor.toString(),
    date: item.date.toISOString(),
    title: item.title,
    detail: item.detail,
    sourceType: item.sourceType,
    sourceIds: item.sourceIds,
  };
}

function serializeTimeline(timeline: PayoutTimeline) {
  return {
    stages: (["queued", "arriving", "received"] as const).map((key) => ({
      key,
      totalMinor: timeline.stages[key].totalMinor.toString(),
      items: timeline.stages[key].items.map(serializeItem),
    })),
    returned: timeline.returned.map(serializeItem),
  };
}

export function walletRouter(env: Env): Router {
  const router = Router();

  router.get(
    "/wallet",
    requireAuth,
    requirePermission("wallet:self"),
    asyncRoute(async (req, res) => {
      const accounts = await prisma.ledgerAccount.findMany({
        where: { subledgerKey: req.auth!.userId, code: { in: CREATOR_CODES } },
        include: { projection: true },
      });
      const byCode = new Map(accounts.map((account) => [account.code, account.projection?.balanceMinor ?? 0n]));

      const earnings = await prisma.earning.findMany({
        where: { creatorId: req.auth!.userId },
        orderBy: { createdAt: "desc" },
      });
      const lifetime = earnings.reduce((sum, earning) => sum + earning.netMinor, 0n);
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const thisMonth = earnings
        .filter((earning) => earning.createdAt >= monthStart)
        .reduce((sum, earning) => sum + earning.netMinor, 0n);
      const nextSettlement = earnings
        .filter((earning) => earning.status === "PENDING_SETTLEMENT" || earning.status === "TRACKING")
        .map((earning) => earning.availableAt)
        .filter((value): value is Date => value !== null)
        .sort((a, b) => a.getTime() - b.getTime())[0];

      sendData(req, res, {
        availableMinor: compact(byCode.get("2120") ?? 0n),
        pendingMinor: compact(byCode.get("2100") ?? 0n),
        heldMinor: compact(byCode.get("2110") ?? 0n),
        processingMinor: compact(byCode.get("2130") ?? 0n),
        lifetimeMinor: compact(lifetime),
        thisMonthMinor: compact(thisMonth),
        nextSettlementAt: nextSettlement?.toISOString() ?? null,
        currency: "INR",
        earnings: earnings.slice(0, 8).map((earning) => ({
          id: earning.id,
          status: earning.status,
          netMinor: earning.netMinor.toString(),
          campaignId: earning.campaignId,
          createdAt: earning.createdAt.toISOString(),
        })),
      });
    }),
  );

  router.get(
    "/wallet/transactions",
    requireAuth,
    requirePermission("wallet:self"),
    asyncRoute(async (req, res) => {
      const entries = await prisma.ledgerEntry.findMany({
        where: {
          account: { subledgerKey: req.auth!.userId, code: { in: CREATOR_CODES } },
        },
        include: { account: true, transaction: true },
        orderBy: { createdAt: "desc" },
        take: 60,
      });

      sendData(req, res, {
        items: entries.map((entry) => ({
          id: entry.id,
          kind: entry.transaction.kind,
          referenceType: entry.transaction.referenceType,
          referenceId: entry.transaction.referenceId,
          direction: entry.direction,
          amountMinor: entry.amountMinor.toString(),
          signedMinor:
            entry.direction === "CREDIT" ? entry.amountMinor.toString() : (-entry.amountMinor).toString(),
          accountCode: entry.account.code,
          createdAt: entry.createdAt.toISOString(),
          metadata: entry.transaction.metadata,
        })),
      });
    }),
  );

  router.get(
    "/wallet/timeline",
    requireAuth,
    requirePermission("wallet:self"),
    asyncRoute(async (req, res) => {
      const creatorId = req.auth!.userId;
      const from = parseDay(req.query.from, false);
      const to = parseDay(req.query.to, true);
      if ((req.query.from && !from) || (req.query.to && !to) || (from && to && from > to)) {
        throw new DomainError("VALIDATION_FAILED", "Choose a start date on or before the end date.");
      }

      const [earnings, withdrawals, accounts] = await Promise.all([
        prisma.earning.findMany({ where: { creatorId } }),
        prisma.withdrawal.findMany({ where: { creatorId }, include: { payoutAccount: true } }),
        prisma.ledgerAccount.findMany({
          where: { subledgerKey: creatorId, code: { in: CREATOR_CODES } },
          include: { projection: true },
        }),
      ]);
      const campaignIds = [...new Set(earnings.map((earning) => earning.campaignId))];
      const [campaigns, rounds] = await Promise.all([
        prisma.campaign.findMany({ where: { id: { in: campaignIds } }, select: { id: true, title: true } }),
        prisma.payoutRound.findMany({ where: { campaignId: { in: campaignIds } } }),
      ]);
      const titles = new Map(campaigns.map((campaign) => [campaign.id, campaign.title]));

      const timelineInput = {
        earnings: earnings.map((earning) => ({
          id: earning.id,
          status: earning.status,
          netMinor: earning.netMinor,
          campaignId: earning.campaignId,
          campaignTitle: titles.get(earning.campaignId) ?? null,
          createdAt: earning.createdAt,
        })),
        rounds: rounds.map((round) => ({
          id: round.id,
          campaignId: round.campaignId,
          roundNumber: round.roundNumber,
          status: round.status,
          closedAt: round.closedAt,
          createdAt: round.createdAt,
        })),
        withdrawals: withdrawals.map((withdrawal) => ({
          id: withdrawal.id,
          status: withdrawal.status,
          amountMinor: withdrawal.requestedAmountMinor,
          requestedAt: withdrawal.requestedAt,
          completedAt: withdrawal.completedAt,
          providerReference: withdrawal.providerReference,
          accountMask: withdrawal.payoutAccount.accountNumberMask,
        })),
      };

      const timeline = buildPayoutTimeline({ ...timelineInput, range: { from, to } });
      // Reconciliation always uses the unfiltered timeline: balances are not date-bound.
      const balances = new Map(accounts.map((account) => [account.code, account.projection?.balanceMinor ?? 0n]));
      const reconciliation = reconcilePayoutTimeline(buildPayoutTimeline(timelineInput), {
        pendingMinor: balances.get("2100") ?? 0n,
        heldMinor: balances.get("2110") ?? 0n,
        processingMinor: balances.get("2130") ?? 0n,
      });

      sendData(req, res, {
        ...serializeTimeline(timeline),
        availableMinor: compact(balances.get("2120") ?? 0n),
        heldMinor: compact(balances.get("2110") ?? 0n),
        reconciled: reconciliation.matches,
        differences: reconciliation.differences,
        currency: "INR",
        sandbox: true,
      });
    }),
  );

  router.get(
    "/wallet/earnings",
    requireAuth,
    requirePermission("wallet:self"),
    asyncRoute(async (req, res) => {
      const earnings = await prisma.earning.findMany({
        where: { creatorId: req.auth!.userId },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      const campaignIds = [...new Set(earnings.map((earning) => earning.campaignId))];
      const campaigns = await prisma.campaign.findMany({
        where: { id: { in: campaignIds } },
        include: { brand: true },
      });
      const byId = new Map(campaigns.map((campaign) => [campaign.id, campaign]));

      sendData(req, res, {
        items: earnings.map((earning) => {
          const campaign = byId.get(earning.campaignId);
          return {
            id: earning.id,
            status: earning.status,
            grossMinor: earning.grossMinor.toString(),
            feeMinor: earning.feeMinor.toString(),
            netMinor: earning.netMinor.toString(),
            createdAt: earning.createdAt.toISOString(),
            availableAt: earning.availableAt?.toISOString() ?? null,
            campaign: campaign ? { id: campaign.id, title: campaign.title, brand: campaign.brand.name } : null,
          };
        }),
      });
    }),
  );

  router.post(
    "/withdrawals/quote",
    requireAuth,
    requirePermission("wallet:self"),
    asyncRoute(async (req, res) => {
      const input = withdrawalQuoteSchema.parse(req.body);
      const amount = BigInt(input.amountMinor);
      if (amount < 10_000n) throw new DomainError("VALIDATION_FAILED", "The minimum withdrawal is ₹100.");
      const available = await getAccountBalanceMinor(prisma, "2120", req.auth!.userId);
      if (amount > available) {
        throw new DomainError("INSUFFICIENT_AVAILABLE_BALANCE", "That amount is more than your available balance.");
      }
      sendData(req, res, {
        amountMinor: amount.toString(),
        feeMinor: "0",
        netMinor: amount.toString(),
        availableMinor: available.toString(),
        sandbox: true,
      });
    }),
  );

  router.get(
    "/payout-accounts",
    requireAuth,
    requirePermission("wallet:self"),
    asyncRoute(async (req, res) => {
      const accounts = await prisma.payoutAccount.findMany({
        where: { creatorId: req.auth!.userId },
        orderBy: { createdAt: "desc" },
      });
      sendData(req, res, {
        items: accounts.map((account) => ({
          id: account.id,
          accountHolderName: account.accountHolderName,
          accountNumberMask: account.accountNumberMask,
          ifscMask: account.ifscMask,
          status: account.status,
          verifiedAt: account.verifiedAt?.toISOString() ?? null,
        })),
      });
    }),
  );

  router.post(
    "/payout-accounts",
    requireAuth,
    requirePermission("wallet:self"),
    asyncRoute(async (req, res) => {
      const input = payoutAccountSchema.parse(req.body);
      const account = await prisma.payoutAccount.create({
        data: {
          id: newId("payoutAccount"),
          creatorId: req.auth!.userId,
          accountHolderName: input.accountHolderName,
          accountNumberEnc: Buffer.from(encryptSecret(input.accountNumber, env.ENCRYPTION_KEY_BASE64)),
          accountNumberMask: maskAccount(input.accountNumber),
          ifscEnc: Buffer.from(encryptSecret(input.ifsc, env.ENCRYPTION_KEY_BASE64)),
          ifscMask: input.ifsc,
          accountType: input.accountType,
          status: env.APP_ENV === "production" ? "PENDING" : "VERIFIED",
          verifiedAt: env.APP_ENV === "production" ? null : new Date(),
        },
      });
      sendData(req, res, {
        account: {
          id: account.id,
          accountNumberMask: account.accountNumberMask,
          status: account.status,
        },
      }, 201);
    }),
  );

  router.post(
    "/withdrawals",
    requireAuth,
    requirePermission("wallet:self"),
    idempotency("withdrawal-create"),
    asyncRoute(async (req, res) => {
      const input = withdrawalCreateSchema.parse(req.body);
      const amount = BigInt(input.amountMinor);
      if (amount < 10_000n) throw new DomainError("VALIDATION_FAILED", "The minimum withdrawal is ₹100.");

      const flag = await prisma.featureFlag.findUnique({ where: { key: "SANDBOX_WITHDRAWALS" } });
      if (!flag?.enabled) throw new DomainError("LIVE_PAYMENTS_DISABLED", "Withdrawals are not enabled on this deployment.");

      const account = await prisma.payoutAccount.findUnique({ where: { id: input.payoutAccountId } });
      if (!account || account.creatorId !== req.auth!.userId) {
        throw new DomainError("PAYOUT_ACCOUNT_UNVERIFIED", "Choose one of your payout accounts.");
      }
      if (account.status !== "VERIFIED") {
        throw new DomainError("PAYOUT_ACCOUNT_UNVERIFIED", "That payout account is not verified.");
      }

      const active = await prisma.withdrawal.findFirst({
        where: { creatorId: req.auth!.userId, status: { in: ["REQUESTED", "UNDER_REVIEW", "PROCESSING"] } },
      });
      if (active) throw new DomainError("WITHDRAWAL_ALREADY_PROCESSED", "A withdrawal is already processing.");

      const withdrawalId = newId("withdrawal");
      const withdrawal = await prisma.$transaction(async (tx) => {
        const available = await getAccountBalanceMinor(tx, "2120", req.auth!.userId);
        if (available < amount) {
          throw new DomainError("INSUFFICIENT_AVAILABLE_BALANCE", "That amount is more than your available balance.");
        }

        await tx.withdrawal.create({
          data: {
            id: withdrawalId,
            creatorId: req.auth!.userId,
            payoutAccountId: account.id,
            requestedAmountMinor: amount,
            netMinor: amount,
            status: "PROCESSING",
            idempotencyKey: req.idempotency?.key ?? withdrawalId,
          },
        });

        await postWithdrawalReservation({
          tx,
          createdBy: req.auth!.userId,
          creatorId: req.auth!.userId,
          withdrawalId,
          amountMinor: amount,
        });

        // Sandbox payout: the deterministic adapter confirms immediately.
        await postPayoutSuccess({
          tx,
          createdBy: req.auth!.userId,
          creatorId: req.auth!.userId,
          withdrawalId,
          amountMinor: amount,
        });

        await tx.withdrawal.update({
          where: { id: withdrawalId },
          data: {
            status: "SUCCEEDED",
            providerReference: `sandbox_payout_${withdrawalId}`,
            completedAt: new Date(),
          },
        });

        await tx.notification.create({
          data: {
            id: newId("notification"),
            userId: req.auth!.userId,
            type: "WITHDRAWAL_UPDATE",
            title: "Sandbox payout complete",
            body: "No real money moved. The sandbox payout is recorded in your ledger.",
            href: "/app/wallet",
            dedupeKey: `withdrawal:${withdrawalId}`,
          },
        });

        await tx.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: "SANDBOX_WITHDRAWAL_SUCCEEDED",
            targetType: "WITHDRAWAL",
            targetId: withdrawalId,
            after: { amountMinor: amount.toString(), provider: "sandbox" },
            requestId: req.requestId,
          },
        });

        return tx.withdrawal.findUniqueOrThrow({ where: { id: withdrawalId } });
      });

      sendData(req, res, {
        withdrawal: {
          id: withdrawal.id,
          amountMinor: withdrawal.requestedAmountMinor.toString(),
          status: withdrawal.status,
          providerReference: withdrawal.providerReference,
          sandbox: true,
        },
      }, 201);
    }),
  );

  router.get(
    "/withdrawals",
    requireAuth,
    requirePermission("wallet:self"),
    asyncRoute(async (req, res) => {
      const withdrawals = await prisma.withdrawal.findMany({
        where: { creatorId: req.auth!.userId },
        orderBy: { requestedAt: "desc" },
        take: 50,
      });
      sendData(req, res, {
        items: withdrawals.map((withdrawal) => ({
          id: withdrawal.id,
          amountMinor: withdrawal.requestedAmountMinor.toString(),
          netMinor: withdrawal.netMinor.toString(),
          status: withdrawal.status,
          providerReference: withdrawal.providerReference,
          requestedAt: withdrawal.requestedAt.toISOString(),
          completedAt: withdrawal.completedAt?.toISOString() ?? null,
        })),
      });
    }),
  );

  return router;
}
