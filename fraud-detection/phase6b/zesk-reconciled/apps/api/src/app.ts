import express, { type Express } from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import type { Env } from "@clipx/config";
import { prisma } from "@clipx/database";
import { postFunding } from "@clipx/financial-engine";
import { verifyRazorpaySignature } from "@clipx/integrations";
import { newId } from "@clipx/utilities";
import { attachAuth, csrfGuard, requestContext } from "./http/context.js";
import { errorHandler } from "./http/errors.js";
import { authRouter } from "./routes/auth.js";
import { googleAuthRouter } from "./routes/auth-google.js";
import { campaignsRouter } from "./routes/campaigns.js";
import { campaignExtrasRouter } from "./routes/campaign-extras.js";
import { submissionsRouter } from "./routes/submissions.js";
import { draftsRouter } from "./routes/drafts.js";
import { walletRouter } from "./routes/wallet.js";
import { brandRouter } from "./routes/brand.js";
import { adminRouter } from "./routes/admin.js";
import { uploadsRouter } from "./routes/uploads.js";
import { invitationRouter, teamRouter } from "./routes/team.js";
import { creatorsRouter, notificationsRouter } from "./routes/public.js";
import { inquiriesRouter } from "./routes/inquiries.js";
import { creatorInsightsRouter } from "./routes/creator-insights.js";
import { contentRouter } from "./routes/content.js";
import { socialAccountsRouter } from "./routes/social-accounts.js";

export function createApp(env: Env): Express {
  const app = express();

  app.set("trust proxy", 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );
  app.use(
    cors({
      origin: env.APP_URL,
      credentials: true,
      allowedHeaders: ["content-type", "authorization", "idempotency-key", "x-csrf-token", "x-request-id"],
    }),
  );
  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buffer) => {
        (req as express.Request).rawBody = buffer.toString("utf8");
      },
    }),
  );
  app.use(cookieParser());
  app.use(requestContext);

  app.use(
    "/api/v1",
    rateLimit({
      windowMs: 60_000,
      limit: 180,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        success: false,
        error: { code: "RATE_LIMITED", message: "Too many requests. Try again shortly." },
      },
    }),
  );

  app.use("/api/v1", attachAuth(env));
  app.use("/api/v1", csrfGuard);

  app.get("/health/live", (_req, res) => {
    res.json({ status: "ok", service: "clipx-api" });
  });

  app.get("/health/ready", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ready", database: "ok", redis: "not_required_for_pilot_reads" });
    } catch {
      res.status(503).json({ status: "unavailable", database: "failed" });
    }
  });

  app.use("/api/v1/uploads", uploadsRouter());
  app.use("/api/v1/auth", authRouter(env));
  app.use("/api/v1/auth", googleAuthRouter(env));
  app.use("/api/v1/campaigns", campaignExtrasRouter());
  app.use("/api/v1/campaigns", campaignsRouter(env));
  app.use("/api/v1", contentRouter());
  app.use("/api/v1", submissionsRouter());
  app.use("/api/v1", draftsRouter());
  app.use("/api/v1", walletRouter(env));
  app.use("/api/v1/brand", brandRouter());
  app.use("/api/v1/admin/team", teamRouter(env));
  app.use("/api/v1/admin", adminRouter());
  app.use("/api/v1/team-invitations", invitationRouter(env));
  app.use("/api/v1", creatorsRouter());
  app.use("/api/v1", notificationsRouter());
  app.use("/api/v1", inquiriesRouter());
  app.use("/api/v1", creatorInsightsRouter());
  app.use("/api/v1", socialAccountsRouter(env));

  app.post(
    "/api/v1/webhooks/razorpay/payments",
    async (req, res, next) => {
      const signature = req.header("x-razorpay-signature");
      if (!signature || !env.RAZORPAY_WEBHOOK_SECRET) {
        res.status(401).json({ success: false, error: { code: "INVALID_WEBHOOK_SIGNATURE" } });
        return;
      }
      if (!verifyRazorpaySignature(req.rawBody ?? "", signature, env.RAZORPAY_WEBHOOK_SECRET)) {
        res.status(401).json({ success: false, error: { code: "INVALID_WEBHOOK_SIGNATURE" } });
        return;
      }

      const event = req.body as {
        event?: string;
        payload?: { payment?: { entity?: { order_id?: string; amount?: number; currency?: string; status?: string } } };
        id?: string;
      };
      // Deduplication needs the provider's own id. Without one the delivery is refused, never guessed.
      const providerEventId = req.header("x-razorpay-event-id") ?? event.id;
      if (!providerEventId || providerEventId.length > 200) {
        res.status(400).json({ success: false, error: { code: "VALIDATION_FAILED", message: "Missing event id." } });
        return;
      }

      try {
        // One transaction: record the delivery, lock the order, check the amount, post the funding.
        // A repeated delivery hits the unique index and changes nothing.
        const outcome = await prisma.$transaction(async (tx) => {
          await tx.webhookEvent.create({
            data: {
              id: newId("webhookEvent"),
              provider: "razorpay",
              providerEventId,
              eventType: event.event ?? "unknown",
              payload: req.body as object,
              signatureValid: true,
              processedAt: new Date(),
            },
          });

          const payment = event.payload?.payment?.entity;
          if (event.event !== "payment.captured" || !payment?.order_id) return "ignored";

          const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM payment_orders WHERE "providerOrderId" = ${payment.order_id} FOR UPDATE`;
          if (!locked[0]) return "unknown_order";
          const order = await tx.paymentOrder.findUniqueOrThrow({ where: { id: locked[0].id }, include: { quote: true } });
          if (order.status === "CAPTURED") return "already_captured";

          // The provider must have captured exactly what the order was created for.
          const captured = typeof payment.amount === "number" && Number.isSafeInteger(payment.amount) ? BigInt(payment.amount) : null;
          const currency = (payment.currency ?? "").toUpperCase();
          if (captured === null || captured !== order.amountMinor || currency !== order.currency.toUpperCase()) {
            await tx.auditLog.create({
              data: {
                id: newId("auditLog"),
                actorType: "SYSTEM",
                action: "PAYMENT_AMOUNT_MISMATCH",
                targetType: "PAYMENT_ORDER",
                targetId: order.id,
                before: { expectedMinor: order.amountMinor.toString(), currency: order.currency },
                after: { capturedMinor: captured?.toString() ?? null, currency: currency || null, providerEventId },
                requestId: req.requestId,
              },
            });
            return "amount_mismatch";
          }

          await postFunding({
            tx,
            createdBy: "razorpay_webhook",
            organizationId: order.organizationId,
            campaignId: order.campaignId,
            paymentId: order.id,
            rewardBudgetMinor: order.quote.rewardBudgetMinor,
            brandFeeMinor: order.quote.brandFeeMinor,
            totalMinor: order.amountMinor,
          });
          await tx.paymentOrder.update({ where: { id: order.id }, data: { status: "CAPTURED", paidAt: new Date() } });
          await tx.paymentQuote.update({ where: { id: order.quoteId }, data: { status: "ACCEPTED" } });
          await tx.campaign.update({
            where: { id: order.campaignId },
            data: { status: "ACTIVE", publishedAt: new Date(), version: { increment: 1 } },
          });
          return "funded";
        });
        res.json({ received: true, outcome });
      } catch (error) {
        const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
        if (code === "P2002") {
          res.json({ received: true, duplicate: true });
          return;
        }
        next(error);
      }
    },
  );

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Route not found.", requestId: "req_unknown" },
    });
  });

  app.use(errorHandler);
  return app;
}
