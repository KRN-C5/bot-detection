import { config } from "dotenv";
import { fileURLToPath } from "node:url";
config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

import { createServer } from "node:http";
import { getEnv } from "@clipx/config";
import { prisma, processAnalyticsQueue, scheduleAnalyticsSync, youtubeRuntimeFromEnv, processSyncQueue, refreshTrending, scheduleSyncs, type AnalyticsQueueResult } from "@clipx/database";
import { createAdapters, integrationConfigFromEnv, type FetchLike } from "@clipx/integrations";
import { dispatchOutbox, scheduleEndedCampaigns } from "./outbox.js";

const PORT = Number(process.env.WORKER_PORT ?? 4100);
const POLL_MS = Number(process.env.WORKER_POLL_MS ?? 2500);
const SCHEDULE_MS = 60_000;
const TRENDING_MS = Number(process.env.WORKER_TRENDING_MS ?? 15 * 60_000);
const SYNC_POLL_MS = Number(process.env.WORKER_SYNC_POLL_MS ?? 5000);
const SYNC_SCHEDULE_MS = Number(process.env.WORKER_SYNC_SCHEDULE_MS ?? 5 * 60_000);

// Official platform adapters. Which ones can do anything depends on the environment.
const adapters = createAdapters(integrationConfigFromEnv(process.env), fetch as unknown as FetchLike);
let lastSync: unknown = null;

let running = true;
let lastTickAt: string | null = null;
let lastResult: unknown = null;

/**
 * Authorized YouTube Analytics. Runs only when both switches are on; the worker then renews
 * tokens and stores reports with the same code the API uses. It never touches submissions,
 * verification or the ledger.
 */
const env = getEnv();
const analyticsOn = env.FEATURE_YOUTUBE_CONNECT && env.FEATURE_YOUTUBE_ANALYTICS_API && env.YOUTUBE_CLIENT_ID !== "" && env.YOUTUBE_CLIENT_SECRET !== "";
const youtube = youtubeRuntimeFromEnv(env);
let analyticsLastRunAt: string | null = null;
let analyticsLast: AnalyticsQueueResult | null = null;

async function analyticsTick(): Promise<void> {
  if (!analyticsOn) return;
  const result = await processAnalyticsQueue(youtube);
  analyticsLastRunAt = new Date().toISOString();
  if (result.claimed > 0 || result.recovered > 0) {
    analyticsLast = result;
    console.log(`[worker] analytics claimed=${result.claimed} done=${result.done} retried=${result.retried} failed=${result.failed} skipped=${result.skipped} recovered=${result.recovered}`);
  }
}

const server = createServer((req, res) => {
  if (req.url === "/health/live") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ status: "ok", service: "clipx-worker", lastTickAt, lastResult, lastSync, analytics: { enabled: analyticsOn, lastRunAt: analyticsLastRunAt, last: analyticsLast } }));
    return;
  }
  if (req.url === "/health/ready") {
    void prisma
      .$queryRaw`SELECT 1`
      .then(() => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ status: "ready", database: "ok" }));
      })
      .catch(() => {
        res.writeHead(503, { "content-type": "application/json" });
        res.end(JSON.stringify({ status: "unavailable" }));
      });
    return;
  }
  res.writeHead(404).end();
});

async function tick(): Promise<void> {
  const result = await dispatchOutbox();
  lastTickAt = new Date().toISOString();
  lastResult = result;
  if (result.claimed > 0) {
    console.log(
      `[worker] outbox claimed=${result.claimed} processed=${result.processed} failed=${result.failed}`,
    );
  }
}

async function schedule(): Promise<void> {
  const created = await scheduleEndedCampaigns();
  if (created > 0) console.log(`[worker] queued ${created} ended campaign(s) for settlement`);
  if (analyticsOn) {
    const queued = await scheduleAnalyticsSync();
    if (queued > 0) console.log(`[worker] queued ${queued} channel(s) for analytics sync`);
  }
}

async function loop(): Promise<void> {
  while (running) {
    try {
      await tick();
    } catch (error) {
      console.error("[worker] tick failed", error);
    }
    try {
      await analyticsTick();
    } catch {
      // Never the error object: it can carry a request to Google.
      console.error("[worker] analytics tick failed");
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

server.listen(PORT, () => {
  console.log(`[worker] health on http://localhost:${PORT}/health/live`);
  console.log(`[worker] polling outbox every ${POLL_MS}ms`);
  console.log(`[worker] youtube analytics sync ${analyticsOn ? "on" : "off"}`);
});

async function trending(): Promise<void> {
  const result = await refreshTrending();
  console.log(`[worker] trending refreshed: ${result.count} campaign(s) ranked`);
}

/** Content sync: run due jobs often, look for posts that are due less often. One job at a time, so a slow platform cannot pile up calls. */
let syncing = false;
async function syncTick(): Promise<void> {
  if (syncing) return;
  syncing = true;
  try {
    const result = await processSyncQueue(adapters, 8);
    if (result.processed > 0) {
      lastSync = { ...result, at: new Date().toISOString() };
      console.log(`[worker] content sync processed=${result.processed} failed=${result.failed}`);
    }
  } finally {
    syncing = false;
  }
}
async function syncSchedule(): Promise<void> {
  const queued = await scheduleSyncs(adapters);
  if (queued > 0) console.log(`[worker] queued ${queued} content sync(s)`);
}

void schedule();
void syncSchedule().catch((error) => console.error("[worker] sync schedule failed", error));
setInterval(() => void syncTick().catch((error) => console.error("[worker] content sync failed", error)), SYNC_POLL_MS);
setInterval(() => void syncSchedule().catch((error) => console.error("[worker] sync schedule failed", error)), SYNC_SCHEDULE_MS);
void trending().catch((error) => console.error("[worker] trending failed", error));
setInterval(() => void trending().catch((error) => console.error("[worker] trending failed", error)), TRENDING_MS);
setInterval(() => void schedule().catch((error) => console.error("[worker] schedule failed", error)), SCHEDULE_MS);
void loop();

const shutdown = async (signal: string): Promise<void> => {
  console.log(`[worker] ${signal} received`);
  running = false;
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
