import { Router } from "express";
import { DomainError } from "@clipx/contracts";
import { prisma } from "@clipx/database";
import { asyncRoute, param } from "../http/context.js";
import { sendData } from "../http/errors.js";

export function creatorsRouter(): Router {
  const router = Router();

  router.get(
    "/creators/:username",
    asyncRoute(async (req, res) => {
      const username = param(req, "username") ?? "";
      const creator = await prisma.creatorProfile.findUnique({
        where: { username },
        include: {
          user: {
            include: {
              profile: true,
              campaignMembers: { include: { campaign: { include: { brand: true } } }, take: 6 },
              earnings: { where: { status: "AVAILABLE" } },
            },
          },
        },
      });
      if (!creator) throw new DomainError("INTERNAL_ERROR", "Creator not found.");

      const totalNet = creator.user.earnings.reduce((sum, earning) => sum + earning.netMinor, 0n);

      sendData(req, res, {
        creator: {
          username: creator.username,
          displayName: creator.user.profile?.displayName ?? creator.username,
          bio: creator.bio,
          niche: creator.niche,
          languages: creator.languages,
          experienceLevel: creator.experienceLevel,
          totalEarnedMinor: totalNet.toString(),
          campaigns: creator.user.campaignMembers.map((member) => ({
            id: member.campaign.id,
            title: member.campaign.title,
            brand: member.campaign.brand.name,
          })),
        },
      });
    }),
  );

  return router;
}

export function notificationsRouter(): Router {
  const router = Router();

  router.get(
    "/notifications",
    asyncRoute(async (req, res) => {
      if (!req.auth) {
        res.status(401).json({
          success: false,
          error: { code: "AUTH_REQUIRED", message: "Sign in to continue.", requestId: req.requestId },
        });
        return;
      }
      const notifications = await prisma.notification.findMany({
        where: { userId: req.auth.userId },
        orderBy: { createdAt: "desc" },
        take: 30,
      });
      sendData(req, res, {
        unread: notifications.filter((notification) => notification.readAt === null).length,
        items: notifications.map((notification) => ({
          id: notification.id,
          type: notification.type,
          title: notification.title,
          body: notification.body,
          href: notification.href,
          read: notification.readAt !== null,
          createdAt: notification.createdAt.toISOString(),
        })),
      });
    }),
  );

  router.post(
    "/notifications/:id/read",
    asyncRoute(async (req, res) => {
      if (!req.auth) {
        res.status(401).json({
          success: false,
          error: { code: "AUTH_REQUIRED", message: "Sign in to continue.", requestId: req.requestId },
        });
        return;
      }
      await prisma.notification.updateMany({
        where: { id: param(req, "id"), userId: req.auth.userId },
        data: { readAt: new Date() },
      });
      sendData(req, res, { read: true });
    }),
  );

  return router;
}
