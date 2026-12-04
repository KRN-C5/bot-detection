import { randomBytes } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import type { Env } from "@clipx/config";
import {
  DomainError,
  type AuthorizedAnalyticsReport,
  type AuthorizedAnalyticsResponse,
  type OwnedVideoView,
  type OwnedVideosResponse,
  type SocialAccountsResponse,
  type SocialConnectStatus,
} from "@clipx/contracts";
import { hashChallengeSecret, isAccountActive, newChallengeSecret, sameHash } from "@clipx/auth";
import { enqueueAnalyticsSync, prisma, type YouTubeAnalyticsReport } from "@clipx/database";
import {
  YOUTUBE_ANALYTICS_SCOPE,
  YOUTUBE_SCOPES,
  YouTubeError,
  buildEmbed,
  buildYouTubeAuthUrl,
  createPkcePair,
  exchangeYouTubeCode,
  fetchOwnChannels,
  listUploads,
  revokeYouTubeToken,
} from "@clipx/integrations";
import { newId } from "@clipx/utilities";
import { asyncRoute, param, requireAuth, requirePermission } from "../http/context.js";
import { sendData } from "../http/errors.js";
import { oauthFetch } from "../content-runtime.js";
import {
  credentialData,
  sealText,
  toSocialAccountView,
  unseal,
  unsealText,
  withYouTubeAccess,
  youtubeAnalyticsEnabled,
  youtubeConfig,
  youtubeConnectEnabled,
} from "../youtube-accounts.js";

/**
 * Connected accounts: the channels a creator's posts are checked against.
 *
 * Separate from signing in. Linking Google as a way into ZESK keeps no Google token and adds
 * no channel; connecting YouTube here adds a channel and never changes how the person signs in.
 */

const STATE_TTL_MS = 10 * 60_000;
const BINDING_COOKIE = "clipx_yb";
const BINDING_PATH = "/api/v1/social-accounts";
const PLATFORMS = ["YOUTUBE", "INSTAGRAM", "TIKTOK", "FACEBOOK", "X"] as const;

/** What the profile page is told after the round trip to Google. Fixed words only, never provider text. */
type Outcome =
  | "connected"
  | "cancelled"
  | "permission_denied"
  | "no_channel"
  | "channel_in_use"
  | "expired"
  | "provider_error"
  | "unavailable"
  | "analytics_connected"
  | "analytics_declined"
  | "analytics_wrong_channel";

function toReport(row: YouTubeAnalyticsReport): AuthorizedAnalyticsReport {
  const daily = (Array.isArray(row.daily) ? row.daily : []) as unknown as AuthorizedAnalyticsReport["daily"];
  return {
    videoId: row.videoId === "" ? null : row.videoId,
    startDate: row.startDate.toISOString().slice(0, 10),
    endDate: row.endDate.toISOString().slice(0, 10),
    dataThrough: daily.at(-1)?.day ?? null,
    fetchedAt: row.fetchedAt.toISOString(),
    totals: (row.totals as unknown as AuthorizedAnalyticsReport["totals"]) ?? null,
    daily,
  };
}

function fail(req: Request, res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ success: false, error: { code, message, requestId: req.requestId } });
}

async function ownAccount(req: Request, res: Response) {
  const account = await prisma.socialAccount.findUnique({ where: { id: param(req, "id") }, include: { credentials: true } });
  // Someone else's account and a missing one look the same from outside.
  if (!account || account.userId !== req.auth!.userId) {
    fail(req, res, 404, "NOT_FOUND", "That account was not found.");
    return null;
  }
  return account;
}

export function socialAccountsRouter(env: Env): Router {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, error: { code: "RATE_LIMITED", message: "Too many attempts. Wait a minute and try again." } },
  });
  const enabled = youtubeConnectEnabled(env);
  const statistics = enabled && env.FEATURE_YOUTUBE_ANALYTICS;
  const analytics = youtubeAnalyticsEnabled(env);

  /** Records an authorization attempt tied to this browser and returns Google's address for it. */
  async function startAuthorization(req: Request, res: Response, input: { purpose: "CONNECT" | "ANALYTICS"; socialAccountId?: string; scopes?: readonly string[] }): Promise<void> {
    const state = randomBytes(32).toString("base64url");
    const binding = newChallengeSecret();
    const pkce = createPkcePair();
    const expiresAt = new Date(Date.now() + STATE_TTL_MS);
    await prisma.$transaction([
      prisma.oAuthState.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 3_600_000) } } }),
      prisma.oAuthState.create({
        data: {
          // Only a hash of the state is kept, so a copy of the table cannot finish anyone's authorization.
          id: hashChallengeSecret(state),
          userId: req.auth!.userId,
          platform: "YOUTUBE",
          purpose: input.purpose,
          socialAccountId: input.socialAccountId ?? null,
          codeVerifier: sealText(env, pkce.verifier),
          bindingHash: binding.hash,
          redirectUri: env.YOUTUBE_REDIRECT_URI,
          expiresAt,
        },
      }),
    ]);
    res.cookie(BINDING_COOKIE, binding.raw, { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: "lax", path: BINDING_PATH, maxAge: STATE_TTL_MS });
    const authorizationUrl = buildYouTubeAuthUrl(youtubeConfig(env), { state, codeChallenge: pkce.challenge, ...(input.scopes ? { scopes: input.scopes } : {}) });
    sendData(req, res, { authorizationUrl, expiresAt: expiresAt.toISOString() });
  }

  router.get(
    "/me/social-accounts",
    requireAuth,
    asyncRoute(async (req, res) => {
      const accounts = await prisma.socialAccount.findMany({
        where: { userId: req.auth!.userId, status: { notIn: ["DISCONNECTED", "REVOKED"] } },
        orderBy: { createdAt: "asc" },
        include: { credentials: { select: { socialAccountId: true, scopes: true } } },
      });
      const status = (platform: string): SocialConnectStatus =>
        platform !== "YOUTUBE" ? "COMING_SOON" : enabled ? "AVAILABLE" : "NOT_CONFIGURED";
      const body: SocialAccountsResponse = {
        items: accounts.map(toSocialAccountView),
        connect: { platforms: PLATFORMS.map((platform) => ({ platform, status: status(platform) })) },
        videoStatistics: statistics,
        analytics,
      };
      sendData(req, res, body);
    }),
  );

  /** Starts an authorization. Returns Google's address; the browser goes there itself. */
  router.post(
    "/social-accounts/youtube/connect",
    requireAuth,
    requirePermission("social:connect"),
    limiter,
    asyncRoute(async (req, res) => {
      if (!enabled) {
        fail(req, res, 503, "YOUTUBE_CONNECT_UNAVAILABLE", "Connecting YouTube is not available right now.");
        return;
      }
      await startAuthorization(req, res, { purpose: "CONNECT" });
    }),
  );

  /**
   * Where Google sends the browser back. Trusts nothing in the address but the state, which must
   * match an unused, unexpired attempt started from this same browser. Always ends in a redirect
   * to the profile page with a fixed outcome word.
   */
  router.get(
    "/social-accounts/youtube/callback",
    limiter,
    asyncRoute(async (req, res) => {
      const back = (outcome: Outcome): void => {
        res.clearCookie(BINDING_COOKIE, { path: BINDING_PATH });
        res.setHeader("cache-control", "no-store");
        res.setHeader("referrer-policy", "no-referrer");
        res.redirect(303, `${env.APP_URL.replace(/\/$/, "")}/app/profile?youtube=${outcome}#profile-accounts`);
      };
      if (!enabled) return back("unavailable");

      const text = (value: unknown, max: number): string | null => (typeof value === "string" && value.length > 0 && value.length <= max ? value : null);
      const state = text(req.query["state"], 200);
      const code = text(req.query["code"], 2000);
      const providerError = text(req.query["error"], 100);
      if (!state) return back("expired");

      const attempt = await prisma.oAuthState.findUnique({ where: { id: hashChallengeSecret(state) } });
      const binding = typeof req.cookies?.[BINDING_COOKIE] === "string" ? (req.cookies[BINDING_COOKIE] as string) : "";
      if (
        !attempt ||
        attempt.platform !== "YOUTUBE" ||
        attempt.consumedAt ||
        attempt.expiresAt.getTime() <= Date.now() ||
        !attempt.bindingHash ||
        !attempt.codeVerifier ||
        !binding ||
        !sameHash(hashChallengeSecret(binding), attempt.bindingHash) ||
        // A different person is signed in on this browser than the one who started.
        (req.auth && req.auth.userId !== attempt.userId)
      ) {
        return back("expired");
      }
      // Single use, whatever happens next.
      const consumed = await prisma.oAuthState.updateMany({ where: { id: attempt.id, consumedAt: null }, data: { consumedAt: new Date() } });
      if (consumed.count !== 1) return back("expired");

      const userId = attempt.userId;
      if (providerError) return back(providerError === "access_denied" ? "cancelled" : "provider_error");
      if (!code) return back("provider_error");
      if (!(await isAccountActive(userId))) return back("expired");

      const config = { ...youtubeConfig(env), redirectUri: attempt.redirectUri };
      let granted: string | null = null;
      try {
        const tokens = await exchangeYouTubeCode(config, { code, codeVerifier: unsealText(env, attempt.codeVerifier) }, oauthFetch());
        granted = tokens.refreshToken ?? tokens.accessToken;
        const refuse = async (outcome: Outcome): Promise<void> => {
          // Nothing is kept, so Google is told to forget the grant.
          await revokeYouTubeToken(granted!, oauthFetch());
          back(outcome);
        };

        if (attempt.purpose === "ANALYTICS") {
          // Adding a permission to a channel that is already connected. Nothing here revokes:
          // Google keeps one grant per person and app, and revoking would cut the existing connection too.
          granted = null;
          const account = attempt.socialAccountId
            ? await prisma.socialAccount.findUnique({ where: { id: attempt.socialAccountId }, include: { credentials: true } })
            : null;
          if (!analytics || !account || account.userId !== userId || account.platform !== "YOUTUBE" || account.status !== "CONNECTED" || !account.credentials) return back("expired");
          const channels = await fetchOwnChannels(tokens.accessToken, oauthFetch());
          // The person picked a different Google account or channel on Google's screen.
          if (!channels.some((item) => item.id === account.externalAccountId)) return back("analytics_wrong_channel");
          // Google lets the person untick a permission. Without it, the stored connection is left exactly as it was.
          if (![...YOUTUBE_SCOPES, YOUTUBE_ANALYTICS_SCOPE].every((scope) => tokens.scopes.includes(scope))) return back("analytics_declined");
          await prisma.$transaction([
            prisma.socialCredential.update({ where: { socialAccountId: account.id }, data: credentialData(env, tokens, account.credentials.refreshTokenEnc) }),
            prisma.socialAccount.update({ where: { id: account.id }, data: { analyticsStatus: null } }),
            prisma.auditLog.create({
              data: { id: newId("auditLog"), actorType: "USER", actorId: userId, action: "SOCIAL_ANALYTICS_AUTHORIZED", targetType: "SOCIAL_ACCOUNT", targetId: account.id, after: { platform: "YOUTUBE", scopes: tokens.scopes }, requestId: req.requestId },
            }),
          ]);
          await enqueueAnalyticsSync(account.id, "AUTHORIZED");
          return back("analytics_connected");
        }

        if (!YOUTUBE_SCOPES.every((scope) => tokens.scopes.includes(scope))) return await refuse("permission_denied");

        const [channel] = await fetchOwnChannels(tokens.accessToken, oauthFetch());
        if (!channel) return await refuse("no_channel");

        const existing = await prisma.socialAccount.findUnique({
          where: { platform_externalAccountId: { platform: "YOUTUBE", externalAccountId: channel.id } },
          include: { credentials: true },
        });
        if (existing && existing.userId !== userId) {
          await prisma.auditLog.create({
            data: { id: newId("auditLog"), actorType: "USER", actorId: userId, action: "SOCIAL_ACCOUNT_CONNECT_REFUSED", targetType: "SOCIAL_ACCOUNT", targetId: existing.id, after: { platform: "YOUTUBE", reason: "CHANNEL_IN_USE" }, requestId: req.requestId },
          });
          // Not revoked: Google keeps one grant per person and app, so revoking here would also
          // cut the connection the other Zesk account already holds for this channel.
          granted = null;
          return back("channel_in_use");
        }

        const now = new Date();
        const details = {
          handle: channel.handle ?? channel.title,
          displayName: channel.title,
          avatarUrl: channel.avatarUrl,
          subscriberCount: channel.subscriberCount,
          videoCount: channel.videoCount,
          uploadsPlaylistId: channel.uploadsPlaylistId,
          status: "CONNECTED",
          // The person signed in to Google as this channel's owner a moment ago.
          ownershipVerifiedAt: now,
          lastSyncedAt: now,
        };
        const accountId = existing?.id ?? newId("socialAccount");
        const credential = credentialData(env, tokens, existing?.credentials?.refreshTokenEnc ?? null);
        try {
          await prisma.$transaction([
            existing
              ? prisma.socialAccount.update({ where: { id: accountId }, data: details })
              : prisma.socialAccount.create({ data: { id: accountId, userId, platform: "YOUTUBE", externalAccountId: channel.id, ...details } }),
            prisma.socialCredential.upsert({ where: { socialAccountId: accountId }, create: { socialAccountId: accountId, ...credential }, update: credential }),
            prisma.auditLog.create({
              data: {
                id: newId("auditLog"),
                actorType: "USER",
                actorId: userId,
                action: existing ? "SOCIAL_ACCOUNT_RECONNECTED" : "SOCIAL_ACCOUNT_CONNECTED",
                targetType: "SOCIAL_ACCOUNT",
                targetId: accountId,
                after: { platform: "YOUTUBE", channelId: channel.id, scopes: tokens.scopes },
                requestId: req.requestId,
              },
            }),
          ]);
        } catch (error) {
          // Two people finishing for the same channel at once: the unique index picks one.
          const prismaCode = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
          if (prismaCode === "P2002") return await refuse("channel_in_use");
          throw error;
        }
        return back("connected");
      } catch (error) {
        if (granted) await revokeYouTubeToken(granted, oauthFetch());
        if (error instanceof YouTubeError) {
          // The reason is ours to log. Google's reply and the tokens are not.
          console.warn(`[youtube-connect] ${error.reason} request=${req.requestId}`);
          return back(error.reason === "INVALID_GRANT" ? "expired" : "provider_error");
        }
        console.error(`[youtube-connect] failed request=${req.requestId}`);
        return back("provider_error");
      }
    }),
  );

  /** Reads the channel again: name, picture, counts. */
  router.post(
    "/social-accounts/:id/refresh",
    requireAuth,
    requirePermission("social:connect"),
    limiter,
    asyncRoute(async (req, res) => {
      const account = await ownAccount(req, res);
      if (!account) return;
      if (account.platform !== "YOUTUBE" || !account.credentials || !enabled) {
        throw new DomainError("SOCIAL_ACCOUNT_NOT_CONNECTED", "Connect this channel with YouTube first.");
      }
      const channels = await withYouTubeAccess(env, account.id, (token) => fetchOwnChannels(token, oauthFetch()));
      const channel = channels.find((item) => item.id === account.externalAccountId);
      if (!channel) throw new DomainError("SOCIAL_OWNERSHIP_MISMATCH", "YouTube no longer lists this channel for the Google account you connected. Reconnect it.");
      const now = new Date();
      const updated = await prisma.socialAccount.update({
        where: { id: account.id },
        data: {
          handle: channel.handle ?? channel.title,
          displayName: channel.title,
          avatarUrl: channel.avatarUrl,
          subscriberCount: channel.subscriberCount,
          videoCount: channel.videoCount,
          uploadsPlaylistId: channel.uploadsPlaylistId,
          status: "CONNECTED",
          ownershipVerifiedAt: account.ownershipVerifiedAt ?? now,
          lastSyncedAt: now,
        },
        include: { credentials: { select: { socialAccountId: true, scopes: true } } },
      });
      sendData(req, res, { account: toSocialAccountView(updated) });
    }),
  );

  /** The creator's own uploads, read live from YouTube with their token. Nothing here is stored. */
  router.get(
    "/social-accounts/:id/videos",
    requireAuth,
    requirePermission("social:read"),
    asyncRoute(async (req, res) => {
      const account = await ownAccount(req, res);
      if (!account) return;
      if (account.platform !== "YOUTUBE" || !account.credentials || !enabled) {
        throw new DomainError("SOCIAL_ACCOUNT_NOT_CONNECTED", "Connect this channel with YouTube first.");
      }
      const pageToken = typeof req.query["pageToken"] === "string" ? req.query["pageToken"] : undefined;
      const page = account.uploadsPlaylistId
        ? await withYouTubeAccess(env, account.id, (token) => listUploads(token, { uploadsPlaylistId: account.uploadsPlaylistId!, pageToken, pageSize: 12 }, oauthFetch()))
        : { videos: [], nextPageToken: null };
      // Only what YouTube itself places on this channel.
      const owned = page.videos.filter((video) => video.channelId === account.externalAccountId);
      const submitted = await prisma.submission.findMany({
        where: { platform: "YOUTUBE", creatorId: req.auth!.userId, externalContentId: { in: owned.map((video) => video.id) } },
        select: { id: true, externalContentId: true },
      });
      const submissionFor = new Map(submitted.map((row) => [row.externalContentId, row.id]));
      const items: OwnedVideoView[] = owned.map((video) => {
        const url = `https://www.youtube.com/watch?v=${video.id}`;
        const playable = video.privacyStatus !== "private" && video.embeddable !== false;
        return {
          id: video.id,
          url,
          title: video.title,
          thumbnailUrl: video.thumbnailUrl,
          publishedAt: video.publishedAt,
          durationSeconds: video.durationSeconds,
          privacyStatus: video.privacyStatus,
          playable,
          embed: playable ? buildEmbed("YOUTUBE", video.id, url) : null,
          views: statistics ? video.views : null,
          likes: statistics ? video.likes : null,
          comments: statistics ? video.comments : null,
          submissionId: submissionFor.get(video.id) ?? null,
        };
      });
      const body: OwnedVideosResponse = {
        account: { id: account.id, displayName: account.displayName, handle: account.handle },
        items,
        nextPageToken: page.nextPageToken,
        statistics,
        fetchedAt: new Date().toISOString(),
      };
      res.setHeader("cache-control", "no-store");
      sendData(req, res, body);
    }),
  );

  /**
   * Asks the owner for read-only YouTube Analytics on a channel they already connected.
   * Incremental: the existing permission stays; the monetary scope is never requested.
   */
  router.post(
    "/social-accounts/:id/analytics/authorize",
    requireAuth,
    requirePermission("social:connect"),
    limiter,
    asyncRoute(async (req, res) => {
      const account = await ownAccount(req, res);
      if (!account) return;
      if (!analytics) {
        fail(req, res, 503, "YOUTUBE_ANALYTICS_UNAVAILABLE", "YouTube Analytics is not available right now.");
        return;
      }
      if (account.platform !== "YOUTUBE" || !account.credentials || account.status !== "CONNECTED") {
        throw new DomainError("SOCIAL_ACCOUNT_NOT_CONNECTED", "Connect this channel with YouTube first.");
      }
      await startAuthorization(req, res, { purpose: "ANALYTICS", socialAccountId: account.id, scopes: [...YOUTUBE_SCOPES, YOUTUBE_ANALYTICS_SCOPE] });
    }),
  );

  /**
   * What the worker last stored from the YouTube Analytics API for this channel and the creator's
   * submitted videos on it. Read from the database; this route never calls YouTube.
   */
  router.get(
    "/social-accounts/:id/analytics",
    requireAuth,
    requirePermission("social:read"),
    asyncRoute(async (req, res) => {
      const account = await ownAccount(req, res);
      if (!account) return;
      const authorized = analytics && account.status === "CONNECTED" && Boolean(account.credentials?.scopes.includes(YOUTUBE_ANALYTICS_SCOPE));
      const [reports, open] = authorized
        ? await Promise.all([
            prisma.youTubeAnalyticsReport.findMany({ where: { socialAccountId: account.id }, orderBy: { videoId: "asc" } }),
            prisma.analyticsSyncJob.count({ where: { socialAccountId: account.id, status: { in: ["QUEUED", "RUNNING"] } } }),
          ])
        : [[], 0];
      const body: AuthorizedAnalyticsResponse = {
        source: "YOUTUBE_ANALYTICS_API",
        authorized,
        status: authorized ? account.analyticsStatus : null,
        lastSyncedAt: authorized ? (account.analyticsSyncedAt?.toISOString() ?? null) : null,
        syncing: open > 0,
        channel: reports.filter((row) => row.videoId === "").map(toReport)[0] ?? null,
        videos: reports.filter((row) => row.videoId !== "").map(toReport),
      };
      res.setHeader("cache-control", "no-store");
      sendData(req, res, body);
    }),
  );

  /** Queues a sync for the worker. Asking twice queues once. */
  router.post(
    "/social-accounts/:id/analytics/sync",
    requireAuth,
    requirePermission("social:connect"),
    limiter,
    asyncRoute(async (req, res) => {
      const account = await ownAccount(req, res);
      if (!account) return;
      if (!analytics || account.status !== "CONNECTED" || !account.credentials?.scopes.includes(YOUTUBE_ANALYTICS_SCOPE)) {
        throw new DomainError("SOCIAL_ACCOUNT_NOT_CONNECTED", "Authorize YouTube Analytics for this channel first.");
      }
      const job = await enqueueAnalyticsSync(account.id, "MANUAL");
      sendData(req, res, { queued: true, alreadyQueued: !job.created });
    }),
  );

  /** Removes the tokens here and asks Google to forget the grant. Past submissions keep their history. */
  router.delete(
    "/social-accounts/:id",
    requireAuth,
    requirePermission("social:connect"),
    limiter,
    asyncRoute(async (req, res) => {
      const account = await ownAccount(req, res);
      if (!account) return;
      if (!account.credentials && account.status !== "NEEDS_RECONNECT") {
        // Accounts recorded by the review team are not the creator's to remove here.
        throw new DomainError("SOCIAL_ACCOUNT_NOT_CONNECTED", "This account was not connected from Zesk. Contact support to change it.");
      }
      let revoked = false;
      if (account.credentials) {
        try {
          const token = account.credentials.refreshTokenEnc ? unseal(env, account.credentials.refreshTokenEnc) : unseal(env, account.credentials.accessTokenEnc);
          revoked = await revokeYouTubeToken(token, oauthFetch());
        } catch {
          revoked = false;
        }
      }
      const referenced = await prisma.submission.count({ where: { socialAccountId: account.id } });
      await prisma.$transaction([
        prisma.socialCredential.deleteMany({ where: { socialAccountId: account.id } }),
        // Authorized data goes with the authorization.
        prisma.youTubeAnalyticsReport.deleteMany({ where: { socialAccountId: account.id } }),
        prisma.analyticsSyncJob.deleteMany({ where: { socialAccountId: account.id } }),
        referenced > 0
          ? prisma.socialAccount.update({ where: { id: account.id }, data: { status: "DISCONNECTED", ownershipVerifiedAt: null, analyticsSyncedAt: null, analyticsStatus: null } })
          : prisma.socialAccount.delete({ where: { id: account.id } }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: req.auth!.userId,
            action: "SOCIAL_ACCOUNT_DISCONNECTED",
            targetType: "SOCIAL_ACCOUNT",
            targetId: account.id,
            after: { platform: account.platform, revokedAtProvider: revoked, kept: referenced > 0 },
            requestId: req.requestId,
          },
        }),
      ]);
      sendData(req, res, { disconnected: true, revokedAtProvider: revoked });
    }),
  );

  return router;
}
