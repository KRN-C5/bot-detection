import "dotenv/config";
import { getEnv } from "@clipx/config";
import { prisma, unsealToken, withChannelAccess, youtubeRuntimeFromEnv } from "@clipx/database";
import { YOUTUBE_ANALYTICS_SCOPE, YouTubeError, fetchAnalyticsReport, fetchOwnChannels, fetchVideos, listUploads } from "@clipx/integrations";

/**
 * Checks every really-connected YouTube channel against Google, read-only, with the same code
 * the API and worker use. Prints outcomes only: never a token, a full email or a full channel id.
 *
 *   pnpm exec tsx scripts/verify-youtube-connection.ts [--renew] [--video <id>]
 *
 * --renew expires the stored access token first, to prove the refresh token still works.
 */

const renew = process.argv.includes("--renew");
const probe = process.argv.includes("--video") ? process.argv[process.argv.indexOf("--video") + 1] : undefined;
const tail = (value: string): string => `…${value.slice(-5)}`;
const day = (date: Date): string => date.toISOString().slice(0, 10);

async function main(): Promise<void> {
  const env = getEnv();
  const runtime = youtubeRuntimeFromEnv(env);
  const accounts = await prisma.socialAccount.findMany({ where: { platform: "YOUTUBE", credentials: { isNot: null } }, include: { credentials: true } });
  if (accounts.length === 0) console.log("No connected YouTube channel.");

  for (const account of accounts) {
    const report: Record<string, unknown> = { account: tail(account.id), channel: tail(account.externalAccountId), status: account.status };
    try {
      const credential = account.credentials!;
      report["storedEncrypted"] = Buffer.from(credential.accessTokenEnc).toString("utf8").startsWith("v1.") && Boolean(credential.refreshTokenEnc);
      report["decryptsWithCurrentKey"] = unsealToken(env.ENCRYPTION_KEY_BASE64, credential.accessTokenEnc).length > 20;
      report["scopes"] = credential.scopes.map((scope) => scope.split("/").pop());

      if (renew) {
        await prisma.socialCredential.update({ where: { socialAccountId: account.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
        await withChannelAccess(runtime, account.id, async () => undefined);
        const after = await prisma.socialCredential.findUniqueOrThrow({ where: { socialAccountId: account.id } });
        report["renewed"] = after.expiresAt !== null && after.expiresAt.getTime() > Date.now() && !Buffer.from(after.accessTokenEnc).equals(Buffer.from(credential.accessTokenEnc));
        report["scopesKeptAfterRenewal"] = after.scopes.length === credential.scopes.length;
      }

      const channels = await withChannelAccess(runtime, account.id, (token) => fetchOwnChannels(token, runtime.fetch));
      const channel = channels.find((item) => item.id === account.externalAccountId);
      report["googleListsThisChannel"] = Boolean(channel);
      if (channel) {
        report["identity"] = { title: channel.title, handle: channel.handle, subscribers: channel.subscriberCount?.toString() ?? null, videos: channel.videoCount, hasPicture: Boolean(channel.avatarUrl) };
        report["matchesStored"] = channel.title === account.displayName && (channel.handle ?? channel.title) === account.handle;
        if (channel.uploadsPlaylistId) {
          const page = await withChannelAccess(runtime, account.id, (token) => listUploads(token, { uploadsPlaylistId: channel.uploadsPlaylistId!, pageSize: 5 }, runtime.fetch));
          report["uploadsReturned"] = page.videos.length;
          report["uploadsAllOnThisChannel"] = page.videos.every((video) => video.channelId === account.externalAccountId);
        }
      }
      if (probe) {
        const [video] = await withChannelAccess(runtime, account.id, (token) => fetchVideos(token, [probe], runtime.fetch));
        report["probeVideo"] = video ? { found: true, onThisChannel: video.channelId === account.externalAccountId } : { found: false };
      }
      if (credential.scopes.includes(YOUTUBE_ANALYTICS_SCOPE)) {
        const end = new Date();
        const analytics = await withChannelAccess(runtime, account.id, (token) =>
          fetchAnalyticsReport(token, { startDate: day(new Date(end.getTime() - 27 * 86_400_000)), endDate: day(end) }, runtime.fetch),
        );
        report["analytics"] = { metricsReturned: analytics.metrics, hasTotals: analytics.totals !== null, days: analytics.daily.length, dataThrough: analytics.daily.at(-1)?.day ?? null };
      } else {
        report["analytics"] = "not authorized";
      }
    } catch (error) {
      report["error"] = error instanceof YouTubeError ? error.reason : "INTERNAL";
    }
    console.log(JSON.stringify(report, null, 1));
  }
}

main()
  .catch(() => {
    console.error("Verification failed to run.");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
