import { randomUUID } from "node:crypto";
import type { Env } from "@clipx/config";
import type { SessionUser } from "@clipx/contracts";
import { prisma } from "@clipx/database";
import { newId } from "@clipx/utilities";
import { expandConsolePermissions, isAdminRole, permissionsForRoles } from "./permissions.js";
import { newRefreshToken, signAccessToken, hashToken } from "./tokens.js";

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  sessionId: string;
  user: SessionUser;
}

interface SessionContext {
  userAgent?: string | null;
  ipHash?: string | null;
}

async function loadSessionUser(userId: string, preferredWorkspaceId: string | null): Promise<SessionUser> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      profile: true,
      creatorProfile: true,
      memberships: { where: { status: "ACTIVE" }, include: { organization: true } },
      userRoles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
    },
  });

  const roleKeys = new Set<string>(user.userRoles.map((entry) => entry.role.key));
  // Custom roles are defined in the database. Built-in roles are defined in code and ignore stored rows.
  const customKeys: string[] = [];
  let customPlatform = false;
  for (const entry of user.userRoles) {
    if (entry.role.isSystem) continue;
    if (entry.role.isPlatform) customPlatform = true;
    for (const link of entry.role.permissions) customKeys.push(link.permission.key);
  }
  const permissions = permissionsForRoles([...roleKeys]);
  for (const key of expandConsolePermissions(customKeys)) permissions.add(key);
  for (const membership of user.memberships) roleKeys.add(membership.roleKey);

  const membership =
    user.memberships.find((entry) => entry.organizationId === preferredWorkspaceId) ??
    user.memberships.find((entry) => entry.organizationId === user.defaultWorkspaceId) ??
    user.memberships[0] ??
    null;

  return {
    id: user.id,
    email: user.email,
    displayName: user.profile?.displayName ?? user.email.split("@")[0] ?? "Member",
    avatarUrl: user.profile?.avatarUrl ?? null,
    roles: [...roleKeys],
    activeWorkspace: membership
      ? {
          id: membership.organizationId,
          name: membership.organization.name,
          type: membership.organization.type,
          role: membership.roleKey,
        }
      : null,
    creatorUsername: user.creatorProfile?.username ?? null,
    isAdmin: customPlatform || [...roleKeys].some(isAdminRole),
    permissions: [...permissions].sort(),
  };
}

export async function createSession(env: Env, userId: string, context: SessionContext = {}): Promise<IssuedTokens> {
  const sessionId = newId("session");
  const familyId = randomUUID();
  const refresh = newRefreshToken();
  const csrfToken = newRefreshToken().raw;
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);

  const user = await loadSessionUser(userId, null);

  await prisma.$transaction([
    prisma.authSession.create({
      data: {
        id: sessionId,
        userId,
        familyId,
        userAgent: context.userAgent ?? null,
        ipHash: context.ipHash ?? null,
      },
    }),
    prisma.refreshToken.create({
      data: {
        id: newId("refreshToken"),
        sessionId,
        tokenHash: refresh.hash,
        expiresAt,
      },
    }),
  ]);

  const accessToken = await signAccessToken(env, {
    sub: userId,
    sessionId,
    workspaceId: user.activeWorkspace?.id ?? null,
    roles: user.roles,
  });

  return { accessToken, refreshToken: refresh.raw, csrfToken, sessionId, user };
}

export async function rotateRefreshToken(env: Env, rawToken: string): Promise<IssuedTokens | null> {
  const tokenHash = hashToken(rawToken);
  const record = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { session: true },
  });

  if (!record) return null;

  if (record.usedAt) {
    await prisma.authSession.updateMany({
      where: { familyId: record.session.familyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "REFRESH_REUSE_DETECTED" },
    });
    return null;
  }

  if (record.session.revokedAt || record.expiresAt.getTime() <= Date.now()) return null;

  const next = newRefreshToken();
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);

  await prisma.$transaction([
    prisma.refreshToken.update({
      where: { id: record.id },
      data: { usedAt: new Date(), replacedBy: next.hash },
    }),
    prisma.refreshToken.create({
      data: {
        id: newId("refreshToken"),
        sessionId: record.sessionId,
        tokenHash: next.hash,
        expiresAt,
      },
    }),
    prisma.authSession.update({
      where: { id: record.sessionId },
      data: { lastUsedAt: new Date() },
    }),
  ]);

  const sessionUser = await loadSessionUser(record.session.userId, null);
  const accessToken = await signAccessToken(env, {
    sub: record.session.userId,
    sessionId: record.sessionId,
    workspaceId: sessionUser.activeWorkspace?.id ?? null,
    roles: sessionUser.roles,
  });

  return {
    accessToken,
    refreshToken: next.raw,
    csrfToken: newRefreshToken().raw,
    sessionId: record.sessionId,
    user: sessionUser,
  };
}

export async function revokeSession(sessionId: string): Promise<void> {
  await prisma.authSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: "USER_LOGOUT" },
  });
}

export async function revokeSessionFamily(sessionId: string): Promise<void> {
  const session = await prisma.authSession.findUnique({ where: { id: sessionId } });
  if (!session) return;
  await prisma.authSession.updateMany({
    where: { familyId: session.familyId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: "LOGOUT_ALL" },
  });
}

export async function getUserForSession(userId: string, workspaceId: string | null): Promise<SessionUser> {
  return loadSessionUser(userId, workspaceId);
}

/** True while the account may act. A suspended or deleted account loses access on its next request, not at token expiry. */
export async function isAccountActive(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
  return user?.status === "ACTIVE";
}

/** Signs an account out everywhere. Used when access is suspended, removed or its role changes. */
export async function revokeAllSessions(userId: string, reason: string): Promise<void> {
  await prisma.authSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
}

export async function switchWorkspace(userId: string, organizationId: string): Promise<SessionUser | null> {
  const membership = await prisma.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
  });
  if (!membership || membership.status !== "ACTIVE") return null;
  await prisma.user.update({ where: { id: userId }, data: { defaultWorkspaceId: organizationId } });
  return loadSessionUser(userId, organizationId);
}

export { permissionsForRoles } from "./permissions.js";
