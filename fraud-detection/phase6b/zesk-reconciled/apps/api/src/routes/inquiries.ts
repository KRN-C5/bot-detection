import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { inquirySchema } from "@clipx/contracts";
import { prisma } from "@clipx/database";
import { newId } from "@clipx/utilities";
import { asyncRoute } from "../http/context.js";
import { sendData } from "../http/errors.js";

const inquiryLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: "RATE_LIMITED", message: "Too many requests from this network. Try again in a few minutes." },
  },
});

/**
 * Public call and demo requests.
 *
 * The form sends a key it generated once when it opened. A retry, a double click
 * or a lost response re-sends the same key and gets the stored inquiry back, so
 * one request can never become two rows. Nothing here books a meeting: the
 * response only says the request was saved.
 */
export function inquiriesRouter(): Router {
  const router = Router();

  router.post(
    "/inquiries",
    inquiryLimiter,
    asyncRoute(async (req, res) => {
      const input = inquirySchema.parse(req.body);

      const existing = await prisma.inquiry.findUnique({ where: { submissionKey: input.submissionKey } });
      if (existing) {
        sendData(req, res, { inquiry: { id: existing.id, status: existing.status, duplicate: true } });
        return;
      }

      const { submissionKey, ...fields } = input;
      try {
        const inquiry = await prisma.inquiry.create({
          data: {
            id: newId("inquiry"),
            submissionKey,
            userId: req.auth?.userId ?? null,
            audience: fields.audience,
            name: fields.name,
            email: fields.email,
            phone: fields.phone ?? null,
            companyName: fields.companyName,
            website: fields.website ?? null,
            businessType: fields.businessType ?? null,
            industry: fields.industry ?? null,
            monthlyRevenueRange: fields.monthlyRevenueRange ?? null,
            monthlyBudgetRange: fields.monthlyBudgetRange ?? null,
            clientCampaignSpend: fields.clientCampaignSpend ?? null,
            mainGoal: fields.mainGoal ?? null,
            referralSource: fields.referralSource ?? null,
            campaignInterest: fields.campaignInterest,
            hasContent: fields.hasContent ?? null,
            ranSimilarCampaigns: fields.ranSimilarCampaigns ?? null,
            exampleUrl: fields.exampleUrl ?? null,
            launchTimeline: fields.launchTimeline ?? null,
            notes: fields.notes ?? null,
          },
        });
        sendData(req, res, { inquiry: { id: inquiry.id, status: inquiry.status, duplicate: false } }, 201);
      } catch (error) {
        // Two identical requests raced: the unique key let one through. Return that one.
        const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
        if (code !== "P2002") throw error;
        const winner = await prisma.inquiry.findUniqueOrThrow({ where: { submissionKey } });
        sendData(req, res, { inquiry: { id: winner.id, status: winner.status, duplicate: true } });
      }
    }),
  );

  return router;
}
