import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type { Env } from "@clipx/config";

export interface AccessClaims {
  sub: string;
  sessionId: string;
  workspaceId: string | null;
  roles: string[];
}

function accessSecret(env: Env): Uint8Array {
  return new TextEncoder().encode(env.JWT_ACCESS_SECRET);
}

export async function signAccessToken(env: Env, claims: AccessClaims): Promise<string> {
  return new SignJWT({
    sid: claims.sessionId,
    wid: claims.workspaceId,
    roles: claims.roles,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(claims.sub)
    .setIssuer("clipx")
    .setAudience("clipx-web")
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(accessSecret(env));
}

export async function verifyAccessToken(env: Env, token: string): Promise<AccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, accessSecret(env), {
      issuer: "clipx",
      audience: "clipx-web",
    });

    const sub = payload.sub;
    const sessionId = typeof payload["sid"] === "string" ? payload["sid"] : null;
    const workspaceId = typeof payload["wid"] === "string" ? payload["wid"] : null;
    const roles = Array.isArray(payload["roles"])
      ? payload["roles"].filter((role): role is string => typeof role === "string")
      : [];

    if (!sub || !sessionId) return null;
    return { sub, sessionId, workspaceId, roles };
  } catch {
    return null;
  }
}

export function newRefreshToken(): { raw: string; hash: string } {
  const raw = randomBytes(48).toString("base64url");
  return { raw, hash: hashToken(raw) };
}

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function newCsrfToken(): string {
  return randomBytes(24).toString("base64url");
}
