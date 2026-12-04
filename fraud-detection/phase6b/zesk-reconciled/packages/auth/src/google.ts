import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type CryptoKey, type JWTVerifyGetKey, type KeyObject } from "jose";

/**
 * Sign in with Google: verification of the ID token Google Identity Services hands the browser.
 *
 * The token is the only thing trusted. Signature, issuer, audience and expiry are checked here
 * against Google's published keys; the caller then checks the nonce against a stored, single-use
 * challenge. No Google access or refresh token is requested, received or stored.
 */

const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

export interface GoogleIdentity {
  /** Google's stable account identifier. The identity; never the email. */
  subject: string;
  email: string;
  emailVerified: boolean;
  displayName: string | null;
  avatarUrl: string | null;
  /** The nonce Google echoed back from the sign-in request. */
  nonce: string | null;
}

export class GoogleTokenError extends Error {
  readonly reason: "INVALID" | "EXPIRED" | "UNVERIFIED_EMAIL";
  constructor(reason: GoogleTokenError["reason"]) {
    super(reason);
    this.name = "GoogleTokenError";
    this.reason = reason;
  }
}

type KeySource = JWTVerifyGetKey | CryptoKey | KeyObject;

let remoteKeys: JWTVerifyGetKey | null = null;
let overrideKeys: KeySource | null = null;

/** Tests sign tokens with a local key. Production always uses Google's published keys. */
export function setGoogleKeySourceForTests(source: KeySource | null): void {
  if (process.env.APP_ENV === "production") throw new Error("Key override is not available in production");
  overrideKeys = source;
}

function keys(): KeySource {
  if (overrideKeys) return overrideKeys;
  remoteKeys ??= createRemoteJWKSet(new URL(GOOGLE_JWKS_URL), { cooldownDuration: 30_000, timeoutDuration: 5_000 });
  return remoteKeys;
}

export async function verifyGoogleIdToken(credential: string, clientId: string): Promise<GoogleIdentity> {
  if (!clientId) throw new GoogleTokenError("INVALID");
  // A Google ID token is a compact JWT of a few kilobytes. Refuse anything else before parsing.
  if (typeof credential !== "string" || credential.length < 100 || credential.length > 8192) {
    throw new GoogleTokenError("INVALID");
  }

  let payload: Record<string, unknown>;
  try {
    const source = keys();
    const options = { issuer: GOOGLE_ISSUERS, audience: clientId, algorithms: ["RS256"], clockTolerance: 30, requiredClaims: ["sub", "exp", "iat"] };
    const result = typeof source === "function" ? await jwtVerify(credential, source, options) : await jwtVerify(credential, source, options);
    payload = result.payload as Record<string, unknown>;
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    throw new GoogleTokenError(code === "ERR_JWT_EXPIRED" ? "EXPIRED" : "INVALID");
  }

  const subject = payload["sub"];
  const email = payload["email"];
  if (typeof subject !== "string" || subject.length === 0 || subject.length > 255) throw new GoogleTokenError("INVALID");
  if (typeof email !== "string" || !email.includes("@") || email.length > 320) throw new GoogleTokenError("INVALID");
  // Google sends a boolean; some paths have sent the string "true".
  const verified = payload["email_verified"] === true || payload["email_verified"] === "true";
  if (!verified) throw new GoogleTokenError("UNVERIFIED_EMAIL");

  const name = payload["name"];
  const picture = payload["picture"];
  const nonce = payload["nonce"];
  return {
    subject,
    email: email.trim().toLowerCase(),
    emailVerified: true,
    displayName: typeof name === "string" && name.trim().length > 0 ? name.trim().slice(0, 60) : null,
    avatarUrl: typeof picture === "string" && /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//i.test(picture) ? picture.slice(0, 500) : null,
    nonce: typeof nonce === "string" ? nonce : null,
  };
}

export function newChallengeSecret(): { raw: string; hash: string } {
  const raw = randomBytes(32).toString("base64url");
  return { raw, hash: hashChallengeSecret(raw) };
}

export function hashChallengeSecret(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function sameHash(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
