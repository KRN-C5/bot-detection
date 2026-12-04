import { Router, type Request } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { Env } from "@clipx/config";
import { DomainError } from "@clipx/contracts";
import {
  CONSOLE_ACTIONS,
  CONSOLE_AREAS,
  CONSOLE_PERMISSION_KEYS,
  ROLE_PERMISSIONS,
  SYSTEM_ROLE_LABELS,
  createSession,
  hashPassword,
  hashToken,
  newRefreshToken,
  revokeAllSessions,
  ungrantablePermissions,
  verifyPassword,
} from "@clipx/auth";
import { prisma, type Prisma } from "@clipx/database";
import { newId, slugify } from "@clipx/utilities";
import { asyncRoute, param, requireAuth, requireConsole, requirePermission } from "../http/context.js";
import { setSessionCookies } from "../http/cookies.js";
import { sendData } from "../http/errors.js";

const INVITE_TTL_DAYS = 7;
const DAY = 86_400_000;

const roleInput = z.object({
  name: z.string().trim().min(2).max(40),
  description: z.string().trim().max(140).optional(),
  permissions: z.array(z.string()).max(CONSOLE_PERMISSION_KEYS.size),
});

const inviteInput = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  roleId: z.string().min(3).max(64),
});

const acceptInput = z.object({
  displayName: z.string().trim().min(2).max(60).optional(),
  password: z.string().min(10).max(128),
});

type RoleWithPermissions = Prisma.RoleGetPayload<{ include: { permissions: { include: { permission: true } }; _count: { select: { userRoles: true } } } }>;

/** The console permission keys a role carries. Built-in roles read from code, custom roles from the database. */
function consoleKeysOf(role: { key: string; isSystem: boolean; permissions: Array<{ permission: { key: string } }> }): string[] {
  if (role.isSystem) {
    const builtIn = ROLE_PERMISSIONS[role.key] ?? [];
    if (builtIn.includes("*")) return [...CONSOLE_PERMISSION_KEYS];
    return builtIn.filter((key) => CONSOLE_PERMISSION_KEYS.has(key));
  }
  return role.permissions.map((link) => link.permission.key).filter((key) => CONSOLE_PERMISSION_KEYS.has(key));
}

function serializeRole(role: RoleWithPermissions) {
  const label = role.isSystem ? SYSTEM_ROLE_LABELS[role.key] : undefined;
  return {
    id: role.id,
    key: role.key,
    name: label?.name ?? role.name,
    description: label?.description ?? role.description ?? "",
    isSystem: role.isSystem,
    isOwnerRole: role.key === "SUPER_ADMIN",
    permissions: consoleKeysOf(role).sort(),
    memberCount: role._count.userRoles,
  };
}

const roleInclude = { permissions: { include: { permission: true } }, _count: { select: { userRoles: true } } } as const;

async function audit(
  tx: Prisma.TransactionClient | typeof prisma,
  req: Request,
  action: string,
  targetType: string,
  targetId: string,
  detail: { before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue; reason?: string } = {},
) {
  await tx.auditLog.create({
    data: {
      id: newId("auditLog"),
      actorType: "USER",
      actorId: req.auth?.userId ?? null,
      action,
      targetType,
      targetId,
      ...(detail.before !== undefined ? { before: detail.before } : {}),
      ...(detail.after !== undefined ? { after: detail.after } : {}),
      ...(detail.reason ? { reason: detail.reason } : {}),
      requestId: req.requestId,
    },
  });
}

/** Rejects unknown keys and anything the acting operator does not hold themselves. */
function assertGrantable(req: Request, keys: readonly string[]) {
  const unknown = keys.filter((key) => !CONSOLE_PERMISSION_KEYS.has(key));
  if (unknown.length > 0) throw new DomainError("VALIDATION_FAILED", `Unknown permission: ${unknown[0]}`);
  const missing = ungrantablePermissions(req.auth!.user.permissions, keys);
  if (missing.length > 0) {
    throw new DomainError("PERMISSION_DENIED", "You can only grant permissions you hold yourself.");
  }
}

async function ensurePermissionRows(tx: Prisma.TransactionClient, keys: readonly string[]) {
  if (keys.length === 0) return [];
  await tx.permission.createMany({
    data: keys.map((key) => ({ id: `per_${key.replaceAll(":", "_")}`, key })),
    skipDuplicates: true,
  });
  return tx.permission.findMany({ where: { key: { in: [...keys] } } });
}

async function loadAssignableRole(req: Request, roleId: string) {
  const role = await prisma.role.findUnique({ where: { id: roleId }, include: roleInclude });
  if (!role || !role.isPlatform) throw new DomainError("VALIDATION_FAILED", "Choose a team role.");
  if (role.key === "SUPER_ADMIN" && !req.auth!.user.permissions.includes("*")) {
    throw new DomainError("PERMISSION_DENIED", "Only a Super Admin can assign the Super Admin role.");
  }
  assertGrantable(req, consoleKeysOf(role));
  return role;
}

/** The platform owner and the operator's own account are never editable from the console. */
async function loadEditableMember(req: Request, userId: string) {
  if (userId === req.auth!.userId) throw new DomainError("PERMISSION_DENIED", "You cannot change your own access.");
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true, userRoles: { include: { role: { include: roleInclude } } } },
  });
  if (!user) throw new DomainError("VALIDATION_FAILED", "Team member not found.");
  if (user.isPlatformOwner) throw new DomainError("PERMISSION_DENIED", "The platform owner's access cannot be changed.");
  const platformRoles = user.userRoles.filter((entry) => entry.role.isPlatform);
  if (platformRoles.length === 0) throw new DomainError("VALIDATION_FAILED", "Team member not found.");
  // An operator cannot edit someone who holds more than they do.
  for (const entry of platformRoles) assertGrantable(req, consoleKeysOf(entry.role));
  if (platformRoles.some((entry) => entry.role.key === "SUPER_ADMIN") && !req.auth!.user.permissions.includes("*")) {
    throw new DomainError("PERMISSION_DENIED", "Only a Super Admin can change another Super Admin.");
  }
  return { user, platformRoles };
}

function inviteUrl(env: Env, token: string): string {
  return `${env.APP_URL.replace(/\/$/, "")}/invite/${token}`;
}

function invitationState(invitation: { status: string; expiresAt: Date }): string {
  if (invitation.status === "PENDING" && invitation.expiresAt.getTime() <= Date.now()) return "EXPIRED";
  return invitation.status;
}

export function teamRouter(env: Env): Router {
  const router = Router();
  router.use(requireAuth, requireConsole);

  router.get(
    "/catalog",
    requirePermission("team:view"),
    asyncRoute(async (req, res) => {
      sendData(req, res, {
        actions: CONSOLE_ACTIONS,
        areas: CONSOLE_AREAS,
        // The builder disables cells the operator cannot grant.
        grantable: req.auth!.user.permissions.includes("*")
          ? [...CONSOLE_PERMISSION_KEYS]
          : req.auth!.user.permissions.filter((key) => CONSOLE_PERMISSION_KEYS.has(key)),
      });
    }),
  );

  router.get(
    "/roles",
    requirePermission("team:view"),
    asyncRoute(async (req, res) => {
      const roles = await prisma.role.findMany({ where: { isPlatform: true }, include: roleInclude, orderBy: [{ isSystem: "desc" }, { name: "asc" }] });
      const order = Object.keys(SYSTEM_ROLE_LABELS);
      const items = roles.map(serializeRole).sort((a, b) => {
        if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
        if (a.isSystem) return order.indexOf(a.key) - order.indexOf(b.key);
        return a.name.localeCompare(b.name);
      });
      sendData(req, res, { items });
    }),
  );

  router.post(
    "/roles",
    requirePermission("team:manage"),
    asyncRoute(async (req, res) => {
      const input = roleInput.parse(req.body);
      const keys = [...new Set(input.permissions)];
      if (keys.length === 0) throw new DomainError("VALIDATION_FAILED", "Give the role at least one permission.");
      assertGrantable(req, keys);
      const id = newId("role");
      const key = `CUSTOM_${slugify(input.name).replaceAll("-", "_").toUpperCase()}_${id.slice(-6).toUpperCase()}`;

      const role = await prisma.$transaction(async (tx) => {
        const clash = await tx.role.findFirst({ where: { isPlatform: true, name: { equals: input.name, mode: "insensitive" } } });
        if (clash) throw new DomainError("VALIDATION_FAILED", "A role with this name already exists.");
        const permissions = await ensurePermissionRows(tx, keys);
        await tx.role.create({
          data: {
            id,
            key,
            name: input.name,
            description: input.description ?? null,
            isSystem: false,
            isPlatform: true,
            createdBy: req.auth!.userId,
            permissions: { create: permissions.map((permission) => ({ permissionId: permission.id })) },
          },
        });
        await audit(tx, req, "TEAM_ROLE_CREATED", "ROLE", id, { after: { name: input.name, permissions: keys } });
        return tx.role.findUniqueOrThrow({ where: { id }, include: roleInclude });
      });
      sendData(req, res, { role: serializeRole(role) }, 201);
    }),
  );

  router.patch(
    "/roles/:id",
    requirePermission("team:manage"),
    asyncRoute(async (req, res) => {
      const input = roleInput.parse(req.body);
      const keys = [...new Set(input.permissions)];
      if (keys.length === 0) throw new DomainError("VALIDATION_FAILED", "Give the role at least one permission.");
      const id = param(req, "id");
      const existing = await prisma.role.findUnique({ where: { id }, include: roleInclude });
      if (!existing || !existing.isPlatform) throw new DomainError("VALIDATION_FAILED", "Role not found.");
      if (existing.isSystem) throw new DomainError("PERMISSION_DENIED", "Built-in roles cannot be edited. Create a custom role instead.");
      // Both the old and the new permission set must be within the operator's own reach.
      assertGrantable(req, consoleKeysOf(existing));
      assertGrantable(req, keys);
      const holdsIt = await prisma.userRole.findFirst({ where: { roleId: id, userId: req.auth!.userId } });
      if (holdsIt) throw new DomainError("PERMISSION_DENIED", "You cannot edit a role you hold yourself.");

      const role = await prisma.$transaction(async (tx) => {
        const permissions = await ensurePermissionRows(tx, keys);
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        await tx.rolePermission.createMany({ data: permissions.map((permission) => ({ roleId: id, permissionId: permission.id })) });
        await tx.role.update({ where: { id }, data: { name: input.name, description: input.description ?? null } });
        await audit(tx, req, "TEAM_ROLE_UPDATED", "ROLE", id, {
          before: { name: existing.name, permissions: consoleKeysOf(existing).sort() },
          after: { name: input.name, permissions: [...keys].sort() },
        });
        return tx.role.findUniqueOrThrow({ where: { id }, include: roleInclude });
      });
      sendData(req, res, { role: serializeRole(role) });
    }),
  );

  router.delete(
    "/roles/:id",
    requirePermission("team:manage"),
    asyncRoute(async (req, res) => {
      const id = param(req, "id");
      const existing = await prisma.role.findUnique({ where: { id }, include: roleInclude });
      if (!existing || !existing.isPlatform) throw new DomainError("VALIDATION_FAILED", "Role not found.");
      if (existing.isSystem) throw new DomainError("PERMISSION_DENIED", "Built-in roles cannot be deleted.");
      assertGrantable(req, consoleKeysOf(existing));
      const pending = await prisma.teamInvitation.count({ where: { roleId: id, status: "PENDING" } });
      if (existing._count.userRoles > 0 || pending > 0) {
        throw new DomainError("VALIDATION_FAILED", "Move its people and revoke its invitations before deleting this role.");
      }
      await prisma.$transaction(async (tx) => {
        await tx.teamInvitation.deleteMany({ where: { roleId: id } });
        await tx.role.delete({ where: { id } });
        await audit(tx, req, "TEAM_ROLE_DELETED", "ROLE", id, { before: { name: existing.name } });
      });
      sendData(req, res, { deleted: true });
    }),
  );

  router.get(
    "/members",
    requirePermission("team:view"),
    asyncRoute(async (req, res) => {
      const users = await prisma.user.findMany({
        where: { userRoles: { some: { role: { isPlatform: true } } }, status: { not: "DELETED" } },
        include: {
          profile: true,
          userRoles: { where: { role: { isPlatform: true } }, include: { role: { include: roleInclude } } },
          sessions: { orderBy: { lastUsedAt: "desc" }, take: 1, select: { lastUsedAt: true } },
        },
        orderBy: { createdAt: "asc" },
        take: 200,
      });
      sendData(req, res, {
        items: users.map((user) => ({
          id: user.id,
          email: user.email,
          displayName: user.profile?.displayName ?? user.email.split("@")[0],
          status: user.status,
          isOwner: user.isPlatformOwner,
          isSelf: user.id === req.auth!.userId,
          roles: user.userRoles.map((entry) => {
            const role = serializeRole(entry.role);
            return { id: role.id, name: role.name, isSystem: role.isSystem };
          }),
          lastActiveAt: user.sessions[0]?.lastUsedAt.toISOString() ?? null,
          joinedAt: user.createdAt.toISOString(),
        })),
      });
    }),
  );

  router.get(
    "/members/:userId/activity",
    requirePermission("team:view"),
    asyncRoute(async (req, res) => {
      const logs = await prisma.auditLog.findMany({
        where: { actorId: param(req, "userId") },
        orderBy: { createdAt: "desc" },
        take: 40,
      });
      sendData(req, res, {
        items: logs.map((log) => ({
          id: log.id,
          action: log.action,
          targetType: log.targetType,
          targetId: log.targetId,
          createdAt: log.createdAt.toISOString(),
        })),
      });
    }),
  );

  router.patch(
    "/members/:userId",
    requirePermission("team:edit"),
    asyncRoute(async (req, res) => {
      const input = z.object({ roleId: z.string().min(3).max(64) }).parse(req.body);
      const { user, platformRoles } = await loadEditableMember(req, param(req, "userId"));
      const role = await loadAssignableRole(req, input.roleId);
      await prisma.$transaction(async (tx) => {
        await tx.userRole.deleteMany({ where: { id: { in: platformRoles.map((entry) => entry.id) } } });
        await tx.userRole.create({ data: { userId: user.id, roleId: role.id } });
        await audit(tx, req, "TEAM_MEMBER_ROLE_CHANGED", "USER", user.id, {
          before: { roles: platformRoles.map((entry) => entry.role.key) },
          after: { roles: [role.key] },
        });
      });
      await revokeAllSessions(user.id, "ROLE_CHANGED");
      sendData(req, res, { userId: user.id, roleId: role.id });
    }),
  );

  router.post(
    "/members/:userId/suspend",
    requirePermission("team:edit"),
    asyncRoute(async (req, res) => {
      const { user } = await loadEditableMember(req, param(req, "userId"));
      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: user.id }, data: { status: "SUSPENDED", version: { increment: 1 } } });
        await audit(tx, req, "TEAM_MEMBER_SUSPENDED", "USER", user.id, { before: { status: user.status }, after: { status: "SUSPENDED" } });
      });
      await revokeAllSessions(user.id, "ACCOUNT_SUSPENDED");
      sendData(req, res, { userId: user.id, status: "SUSPENDED" });
    }),
  );

  router.post(
    "/members/:userId/restore",
    requirePermission("team:edit"),
    asyncRoute(async (req, res) => {
      const { user } = await loadEditableMember(req, param(req, "userId"));
      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: user.id }, data: { status: "ACTIVE", version: { increment: 1 } } });
        await audit(tx, req, "TEAM_MEMBER_RESTORED", "USER", user.id, { before: { status: user.status }, after: { status: "ACTIVE" } });
      });
      sendData(req, res, { userId: user.id, status: "ACTIVE" });
    }),
  );

  /** Removes console access. The account and its history stay; only the platform roles go. */
  router.delete(
    "/members/:userId",
    requirePermission("team:delete"),
    asyncRoute(async (req, res) => {
      const { user, platformRoles } = await loadEditableMember(req, param(req, "userId"));
      await prisma.$transaction(async (tx) => {
        await tx.userRole.deleteMany({ where: { id: { in: platformRoles.map((entry) => entry.id) } } });
        await audit(tx, req, "TEAM_MEMBER_REMOVED", "USER", user.id, { before: { roles: platformRoles.map((entry) => entry.role.key) } });
      });
      await revokeAllSessions(user.id, "ACCESS_REMOVED");
      sendData(req, res, { userId: user.id, removed: true });
    }),
  );

  router.get(
    "/invitations",
    requirePermission("team:view"),
    asyncRoute(async (req, res) => {
      const invitations = await prisma.teamInvitation.findMany({
        where: { status: { in: ["PENDING", "REVOKED"] } },
        include: { role: { include: roleInclude } },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      sendData(req, res, {
        items: invitations.map((invitation) => ({
          id: invitation.id,
          email: invitation.email,
          role: { id: invitation.roleId, name: serializeRole(invitation.role).name },
          status: invitationState(invitation),
          expiresAt: invitation.expiresAt.toISOString(),
          sentAt: invitation.lastSentAt.toISOString(),
          sendCount: invitation.sendCount,
        })),
      });
    }),
  );

  router.post(
    "/invitations",
    requirePermission("team:create"),
    asyncRoute(async (req, res) => {
      const input = inviteInput.parse(req.body);
      const role = await loadAssignableRole(req, input.roleId);

      const existingUser = await prisma.user.findUnique({
        where: { email: input.email },
        include: { userRoles: { include: { role: true } } },
      });
      if (existingUser?.userRoles.some((entry) => entry.role.isPlatform)) {
        throw new DomainError("VALIDATION_FAILED", "This person is already on the team.");
      }

      const token = newRefreshToken();
      const id = newId("invitation");
      try {
        await prisma.$transaction(async (tx) => {
          // Lapsed invitations are closed first so the one-pending-per-email index only sees live ones.
          await tx.teamInvitation.updateMany({
            where: { email: input.email, status: "PENDING", expiresAt: { lte: new Date() } },
            data: { status: "REVOKED", revokedAt: new Date() },
          });
          await tx.teamInvitation.create({
            data: {
              id,
              email: input.email,
              roleId: role.id,
              tokenHash: token.hash,
              invitedById: req.auth!.userId,
              expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * DAY),
            },
          });
          await audit(tx, req, "TEAM_INVITATION_SENT", "TEAM_INVITATION", id, { after: { email: input.email, role: role.key } });
        });
      } catch (error) {
        if (typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002") {
          throw new DomainError("VALIDATION_FAILED", "This email already has a pending invitation. Resend or revoke it.");
        }
        throw error;
      }

      // The raw token leaves the server exactly once, here. Only its hash is stored.
      sendData(req, res, { invitationId: id, email: input.email, inviteUrl: inviteUrl(env, token.raw), expiresInDays: INVITE_TTL_DAYS }, 201);
    }),
  );

  router.post(
    "/invitations/:id/resend",
    requirePermission("team:create"),
    asyncRoute(async (req, res) => {
      const id = param(req, "id");
      const invitation = await prisma.teamInvitation.findUnique({ where: { id }, include: { role: true } });
      if (!invitation || invitation.status !== "PENDING") throw new DomainError("VALIDATION_FAILED", "This invitation is no longer open.");
      await loadAssignableRole(req, invitation.roleId);
      // A resend issues a new link and kills the old one.
      const token = newRefreshToken();
      const updated = await prisma.teamInvitation.updateMany({
        where: { id, status: "PENDING" },
        data: { tokenHash: token.hash, expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * DAY), lastSentAt: new Date(), sendCount: { increment: 1 } },
      });
      if (updated.count !== 1) throw new DomainError("VALIDATION_FAILED", "This invitation is no longer open.");
      await audit(prisma, req, "TEAM_INVITATION_RESENT", "TEAM_INVITATION", id, { after: { email: invitation.email } });
      sendData(req, res, { invitationId: id, email: invitation.email, inviteUrl: inviteUrl(env, token.raw), expiresInDays: INVITE_TTL_DAYS });
    }),
  );

  router.post(
    "/invitations/:id/revoke",
    requirePermission("team:create"),
    asyncRoute(async (req, res) => {
      const id = param(req, "id");
      const updated = await prisma.teamInvitation.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "REVOKED", revokedAt: new Date() },
      });
      if (updated.count !== 1) throw new DomainError("VALIDATION_FAILED", "This invitation is no longer open.");
      await audit(prisma, req, "TEAM_INVITATION_REVOKED", "TEAM_INVITATION", id);
      sendData(req, res, { invitationId: id, status: "REVOKED" });
    }),
  );

  return router;
}

/** Public side of an invitation: preview and accept. The token is the only credential. */
export function invitationRouter(env: Env): Router {
  const router = Router();
  const limiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false });
  const tokenShape = z.string().min(40).max(128).regex(/^[A-Za-z0-9_-]+$/);

  const generic = () => new DomainError("VALIDATION_FAILED", "This invitation is invalid, expired or already used.");

  async function findOpen(rawToken: string) {
    const parsed = tokenShape.safeParse(rawToken);
    if (!parsed.success) throw generic();
    const invitation = await prisma.teamInvitation.findUnique({ where: { tokenHash: hashToken(parsed.data) }, include: { role: true } });
    if (!invitation || invitation.status !== "PENDING" || invitation.expiresAt.getTime() <= Date.now()) throw generic();
    return invitation;
  }

  router.get(
    "/:token",
    limiter,
    asyncRoute(async (req, res) => {
      const invitation = await findOpen(param(req, "token"));
      const [inviter, account] = await Promise.all([
        prisma.userProfile.findUnique({ where: { userId: invitation.invitedById } }),
        prisma.user.findUnique({ where: { email: invitation.email }, select: { id: true } }),
      ]);
      const label = invitation.role.isSystem ? SYSTEM_ROLE_LABELS[invitation.role.key] : undefined;
      sendData(req, res, {
        email: invitation.email,
        roleName: label?.name ?? invitation.role.name,
        invitedBy: inviter?.displayName ?? "The Zesk team",
        expiresAt: invitation.expiresAt.toISOString(),
        hasAccount: Boolean(account),
      });
    }),
  );

  router.post(
    "/:token/accept",
    limiter,
    asyncRoute(async (req, res) => {
      const input = acceptInput.parse(req.body);
      const invitation = await findOpen(param(req, "token"));
      const existing = await prisma.user.findUnique({ where: { email: invitation.email } });

      if (existing) {
        if (existing.status !== "ACTIVE") throw generic();
        // An existing account must prove ownership with its own password.
        const valid = existing.passwordHash ? await verifyPassword(existing.passwordHash, input.password) : false;
        if (!valid) throw new DomainError("VALIDATION_FAILED", "Enter the password for your existing Zesk account.");
      } else if (!input.displayName) {
        throw new DomainError("VALIDATION_FAILED", "Enter your name.");
      }
      const passwordHash = existing ? null : await hashPassword(input.password);

      const userId = await prisma.$transaction(async (tx) => {
        // Single use: only one request can move the row out of PENDING.
        const claimed = await tx.teamInvitation.updateMany({
          where: { id: invitation.id, status: "PENDING", expiresAt: { gt: new Date() }, tokenHash: invitation.tokenHash },
          data: { status: "ACCEPTED", acceptedAt: new Date() },
        });
        if (claimed.count !== 1) throw generic();

        let id = existing?.id;
        if (!id) {
          id = newId("user");
          await tx.user.create({
            data: {
              id,
              email: invitation.email,
              passwordHash,
              // Receiving the link proves control of the mailbox.
              emailVerifiedAt: new Date(),
              profile: { create: { displayName: input.displayName! } },
            },
          });
        }
        await tx.userRole.create({ data: { userId: id, roleId: invitation.roleId } });
        await tx.teamInvitation.update({ where: { id: invitation.id }, data: { acceptedUserId: id } });
        await tx.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: id,
            action: "TEAM_INVITATION_ACCEPTED",
            targetType: "TEAM_INVITATION",
            targetId: invitation.id,
            after: { role: invitation.role.key },
            requestId: req.requestId,
          },
        });
        return id;
      });

      const tokens = await createSession(env, userId, { userAgent: req.header("user-agent") ?? null });
      setSessionCookies(env, res, tokens);
      sendData(req, res, { user: tokens.user, csrfToken: tokens.csrfToken }, 201);
    }),
  );

  return router;
}
