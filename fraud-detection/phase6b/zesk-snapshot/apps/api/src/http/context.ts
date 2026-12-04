import type { NextFunction, Request, Response } from "express";
import { randomUUID } from "node:crypto";
import type { Env } from "@clipx/config";
import type { SessionUser } from "@clipx/contracts";
import { getUserForSession, isAccountActive, permissionSetAllows, verifyAccessToken } from "@clipx/auth";
import { prisma } from "@clipx/database";

export interface AuthContext {
  userId: string;
  sessionId: string;
  roles: string[];
  user: SessionUser;
  viaCookie: boolean;
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthContext;
      rawBody?: string;
      idempotency?: {
        key: string;
        scope: string;
        requestHash: string;
      };
    }
  }
}

export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header("x-request-id");
  req.requestId = incoming && incoming.length <= 100 ? incoming : `req_${randomUUID()}`;
  res.setHeader("x-request-id", req.requestId);
  next();
}

export function param(req: Request, name: string): string {
  const value = req.params[name];
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export function attachAuth(env: Env) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const header = req.header("authorization");
      const bearer = header?.startsWith("Bearer ") ? header.slice(7) : null;
      const cookieToken = typeof req.cookies?.["clipx_at"] === "string" ? req.cookies["clipx_at"] : null;
      const token = bearer ?? cookieToken;
      if (!token) return next();

      const claims = await verifyAccessToken(env, token);
      if (!claims) return next();

      const session = await prisma.authSession.findUnique({ where: { id: claims.sessionId } });
      if (!session || session.revokedAt || session.userId !== claims.sub) return next();

      if (!(await isAccountActive(claims.sub))) return next();

      const user = await getUserForSession(claims.sub, claims.workspaceId);
      req.auth = {
        userId: claims.sub,
        sessionId: claims.sessionId,
        roles: user.roles,
        user,
        viaCookie: !bearer && Boolean(cookieToken),
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({
      success: false,
      error: {
        code: "AUTH_REQUIRED",
        message: "Sign in to continue.",
        requestId: req.requestId,
      },
    });
    return;
  }
  next();
}

export function csrfGuard(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth?.viaCookie || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const header = req.header("x-csrf-token");
  const cookie = typeof req.cookies?.["clipx_csrf"] === "string" ? req.cookies["clipx_csrf"] : null;
  if (!header || !cookie || header !== cookie) {
    res.status(403).json({
      success: false,
      error: {
        code: "CSRF_INVALID",
        message: "Refresh the page and try again.",
        requestId: req.requestId,
      },
    });
    return;
  }
  next();
}

export function requirePermission(permission: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({
        success: false,
        error: { code: "AUTH_REQUIRED", message: "Sign in to continue.", requestId: req.requestId },
      });
      return;
    }
    // Effective permissions cover built-in roles and custom roles stored in the database.
    if (!permissionSetAllows(req.auth.user.permissions, permission)) {
      res.status(403).json({
        success: false,
        error: {
          code: "PERMISSION_DENIED",
          message: "Your workspace role does not allow this action.",
          requestId: req.requestId,
        },
      });
      return;
    }
    next();
  };
}

/** Any platform role, built-in or custom. Used to open the console; each action has its own check. */
export function requireConsole(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth?.user.isAdmin) {
    res.status(req.auth ? 403 : 401).json({
      success: false,
      error: {
        code: req.auth ? "PERMISSION_DENIED" : "AUTH_REQUIRED",
        message: req.auth ? "This area is for the Zesk team." : "Sign in to continue.",
        requestId: req.requestId,
      },
    });
    return;
  }
  next();
}

export function can(req: Request, permission: string): boolean {
  return Boolean(req.auth && permissionSetAllows(req.auth.user.permissions, permission));
}

export function asyncRoute<T extends Request>(
  handler: (req: T, res: Response, next: NextFunction) => Promise<unknown> | unknown,
) {
  return (req: T, res: Response, next: NextFunction): void => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
