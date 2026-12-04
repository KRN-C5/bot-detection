import { z } from "zod";
import { createHash } from "node:crypto";

/** SHA-256 of the key shipped in .env.example, so production can refuse it without the key living in code. */
const EXAMPLE_ENCRYPTION_KEY_SHA256 = "454e6365b398aae0fae88e152af9f66d7fcd7006486620649698ee5c3dd7873a";

const booleanFlag = z
  .string()
  .transform((value) => value === "1" || value.toLowerCase() === "true")
  .pipe(z.boolean());

const envSchema = z
  .object({
    APP_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
    APP_URL: z.string().url().default("http://localhost:3000"),
    API_URL: z.string().url().default("http://localhost:4000"),
    API_PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

    DATABASE_URL: z.string().min(1),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    REDIS_URL: z.string().min(1),

    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    COOKIE_DOMAIN: z.string().min(1).default("localhost"),
    COOKIE_SECURE: booleanFlag.default("false"),
    CSRF_SECRET: z.string().min(32),

    ENCRYPTION_KEY_BASE64: z
      .string()
      .refine((value) => Buffer.from(value, "base64").length === 32, {
        message: "ENCRYPTION_KEY_BASE64 must decode to exactly 32 bytes",
      }),

    RAZORPAY_MODE: z.enum(["test", "live"]).default("test"),
    RAZORPAY_KEY_ID: z.string().default(""),
    RAZORPAY_KEY_SECRET: z.string().default(""),
    RAZORPAY_WEBHOOK_SECRET: z.string().default(""),
    RAZORPAYX_ACCOUNT_NUMBER: z.string().default(""),
    ALLOW_LIVE_PAYMENTS: booleanFlag.default("false"),

    /**
     * Web client for Sign in with Google (OpenID Connect, scopes openid email profile).
     * A separate client from the YouTube one. The ID-token flow needs no client secret and no redirect URI.
     */
    GOOGLE_AUTH_CLIENT_ID: z.string().default(""),
    /** One-click demo sign-in on the login page. Local and isolated sandboxes only; refused in production. */
    ENABLE_DEMO_LOGINS: booleanFlag.default("false"),

    YOUTUBE_CLIENT_ID: z.string().default(""),
    YOUTUBE_CLIENT_SECRET: z.string().default(""),
    YOUTUBE_REDIRECT_URI: z.string().default(""),
    /** Server key for the YouTube Data API. Read only when FEATURE_YOUTUBE is on. */
    YOUTUBE_API_KEY: z.string().default(""),
    INSTAGRAM_CLIENT_ID: z.string().default(""),
    INSTAGRAM_CLIENT_SECRET: z.string().default(""),

    AWS_REGION: z.string().default("ap-south-1"),
    S3_BUCKET_UPLOADS: z.string().default(""),
    S3_BUCKET_PRIVATE: z.string().default(""),
    SES_FROM_ADDRESS: z.string().default(""),

    SENTRY_DSN: z.string().default(""),

    /** Public statistics read with YOUTUBE_API_KEY. Says nothing about who owns a video. */
    FEATURE_YOUTUBE: booleanFlag.default("false"),
    /** Creators connect a channel with Google OAuth (youtube.readonly). Stores encrypted tokens; moves no money. */
    FEATURE_YOUTUBE_CONNECT: booleanFlag.default("false"),
    /** Owner-authorised counts for a connected creator's own videos. Display only; never stored as verified readings. */
    FEATURE_YOUTUBE_ANALYTICS: booleanFlag.default("false"),
    /**
     * Lets a platform reading move a post past verification without a reviewer, and only for a post
     * whose channel the creator has proved they own. Off: every post waits for a person.
     */
    FEATURE_PROVIDER_AUTO_VERIFY: booleanFlag.default("false"),
    /** YouTube Analytics API for a connected channel (yt-analytics.readonly, never the monetary scope). Display only. */
    FEATURE_YOUTUBE_ANALYTICS_API: booleanFlag.default("false"),
    FEATURE_INSTAGRAM: booleanFlag.default("false"),
    FEATURE_WITHDRAWALS: booleanFlag.default("false"),
    FEATURE_AGENCIES: booleanFlag.default("false"),
    FEATURE_FRAUD_SCORING: booleanFlag.default("false"),

    SEED_DEMO_DATA: booleanFlag.default("true"),
  })
  .superRefine((env, ctx) => {
    if (env.RAZORPAY_MODE === "live" && !env.ALLOW_LIVE_PAYMENTS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["RAZORPAY_MODE"],
        message: "RAZORPAY_MODE=live requires ALLOW_LIVE_PAYMENTS=1",
      });
    }

    if (env.RAZORPAY_MODE === "live" && env.APP_ENV !== "production") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["RAZORPAY_MODE"],
        message: "live payments are only allowed when APP_ENV=production",
      });
    }

    if (env.ALLOW_LIVE_PAYMENTS && env.APP_ENV !== "production") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ALLOW_LIVE_PAYMENTS"],
        message: "ALLOW_LIVE_PAYMENTS must stay 0 outside production",
      });
    }

    // The key published in .env.example protects nothing. Fine for a laptop, never for real tokens.
    if (env.APP_ENV === "production" && createHash("sha256").update(env.ENCRYPTION_KEY_BASE64).digest("hex") === EXAMPLE_ENCRYPTION_KEY_SHA256) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ENCRYPTION_KEY_BASE64"],
        message: "ENCRYPTION_KEY_BASE64 is the example key. Generate a new one (scripts/rotate-encryption-key.ts)",
      });
    }

    if (env.APP_ENV === "production" && env.ENABLE_DEMO_LOGINS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ENABLE_DEMO_LOGINS"],
        message: "ENABLE_DEMO_LOGINS must stay 0 in production",
      });
    }

    if (env.GOOGLE_AUTH_CLIENT_ID !== "" && env.GOOGLE_AUTH_CLIENT_ID === env.YOUTUBE_CLIENT_ID) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["GOOGLE_AUTH_CLIENT_ID"],
        message: "Sign-in must use its own OAuth client, not the YouTube client",
      });
    }

    if (env.FEATURE_YOUTUBE_CONNECT) {
      if (env.YOUTUBE_CLIENT_ID === "" || env.YOUTUBE_CLIENT_SECRET === "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["FEATURE_YOUTUBE_CONNECT"],
          message: "FEATURE_YOUTUBE_CONNECT=1 requires YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET",
        });
      }
      // Google only redirects to a URI registered on the client, and the callback route lives at one path.
      if (env.YOUTUBE_REDIRECT_URI !== `${env.API_URL.replace(/\/$/, "")}/api/v1/social-accounts/youtube/callback`) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["YOUTUBE_REDIRECT_URI"],
          message: "YOUTUBE_REDIRECT_URI must be API_URL + /api/v1/social-accounts/youtube/callback",
        });
      }
    }

    if (env.FEATURE_YOUTUBE_ANALYTICS_API && !env.FEATURE_YOUTUBE_CONNECT) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["FEATURE_YOUTUBE_ANALYTICS_API"],
        message: "FEATURE_YOUTUBE_ANALYTICS_API needs FEATURE_YOUTUBE_CONNECT",
      });
    }

    if (env.FEATURE_YOUTUBE_ANALYTICS && !env.FEATURE_YOUTUBE_CONNECT) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["FEATURE_YOUTUBE_ANALYTICS"],
        message: "FEATURE_YOUTUBE_ANALYTICS needs FEATURE_YOUTUBE_CONNECT",
      });
    }

    if (env.APP_ENV === "production") {
      if (!env.COOKIE_SECURE) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["COOKIE_SECURE"],
          message: "COOKIE_SECURE must be true in production",
        });
      }
      if (env.RAZORPAY_KEY_ID === "" || env.RAZORPAY_KEY_SECRET === "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["RAZORPAY_KEY_ID"],
          message: "Razorpay keys are required in production",
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const lines = result.error.issues.map(
      (issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`,
    );
    throw new Error(`Invalid environment:\n${lines.join("\n")}`);
  }

  return result.data;
}

let cached: Env | undefined;

export function getEnv(): Env {
  cached ??= parseEnv();
  return cached;
}

export function resetEnvCache(): void {
  cached = undefined;
}
