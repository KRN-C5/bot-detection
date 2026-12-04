import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveContentUrl } from "../../packages/integrations/src/content";
import { buildEmbed, createAdapters, EMBED_ORIGINS, expandShortLink, parseIsoDuration, platformCapabilities, RateLimitedError, resolveSubmittedUrl, TransientPlatformError, type FetchLike } from "../../packages/integrations/src/video";

const reply = (status: number, body: unknown = null, headers: Record<string, string> = {}) => ({ status, ok: status >= 200 && status < 300, headers: { get: (name: string) => headers[name.toLowerCase()] ?? null }, json: async () => body });
const off = { youtubeApiKey: "", youtubeStatsEnabled: false, youtubeOAuthConfigured: false, instagramConfigured: false };

describe("link normalisation", () => {
  it.each([
    ["https://youtu.be/jNQXAC9IVRw?si=abc", "YOUTUBE", "jNQXAC9IVRw"],
    ["https://www.youtube.com/shorts/jNQXAC9IVRw?feature=share", "YOUTUBE", "jNQXAC9IVRw"],
    ["https://m.youtube.com/watch?v=jNQXAC9IVRw&t=4s", "YOUTUBE", "jNQXAC9IVRw"],
    ["https://www.instagram.com/reel/Cabc123_x/?igsh=zzz", "INSTAGRAM", "Cabc123_x"],
    ["https://www.instagram.com/p/Cabc123_x/", "INSTAGRAM", "Cabc123_x"],
    ["https://www.tiktok.com/@scout2015/video/6718335390845095173?lang=en", "TIKTOK", "6718335390845095173"],
  ])("%s", (url, platform, id) => {
    expect(resolveContentUrl(url)).toMatchObject({ platform, externalContentId: id });
  });

  it("refuses other sites and non-http schemes", () => {
    expect(() => resolveContentUrl("https://vimeo.com/123")).toThrow(/platform/);
    expect(() => resolveContentUrl("javascript:alert(1)")).toThrow();
    expect(() => resolveContentUrl("https://youtube.com.evil.example/watch?v=jNQXAC9IVRw")).toThrow();
  });
});

describe("share links", () => {
  it("follows a TikTok share link to the post", async () => {
    const fetchImpl: FetchLike = async () => reply(301, null, { location: "https://www.tiktok.com/@scout2015/video/6718335390845095173?_r=1" });
    await expect(resolveSubmittedUrl("https://vm.tiktok.com/ZMabc123/", fetchImpl)).resolves.toMatchObject({ platform: "TIKTOK", externalContentId: "6718335390845095173" });
  });
  it("refuses a redirect that leaves the allow-list (SSRF)", async () => {
    for (const location of ["http://169.254.169.254/latest/meta-data", "https://internal.example/admin", "https://www.tiktok.com.evil.example/x"]) {
      const fetchImpl: FetchLike = async () => reply(302, null, { location });
      await expect(expandShortLink("https://vm.tiktok.com/ZMabc123/", fetchImpl)).rejects.toThrow(/do not accept/);
    }
  });
  it("stops after three hops", async () => {
    let calls = 0;
    const fetchImpl: FetchLike = async () => (calls++, reply(302, null, { location: "https://vt.tiktok.com/again/" }));
    await expect(expandShortLink("https://vm.tiktok.com/ZMabc123/", fetchImpl)).rejects.toThrow(/too many/);
    expect(calls).toBe(3);
  });
  it("never requests a host that is not a known share host", async () => {
    let calls = 0;
    const fetchImpl: FetchLike = async () => (calls++, reply(200));
    await expect(resolveSubmittedUrl("https://www.youtube.com/watch?v=jNQXAC9IVRw", fetchImpl)).resolves.toBeTruthy();
    expect(calls).toBe(0);
  });
});

describe("embeds", () => {
  it("builds official player URLs from validated ids only", () => {
    expect(buildEmbed("YOUTUBE", "jNQXAC9IVRw", "")!.src).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/jNQXAC9IVRw\?/);
    expect(buildEmbed("TIKTOK", "6718335390845095173", "")!.src).toMatch(/^https:\/\/www\.tiktok\.com\/player\/v1\/6718335390845095173\?/);
    expect(buildEmbed("INSTAGRAM", "Cabc123_x", "https://www.instagram.com/p/Cabc123_x/")!.src).toBe("https://www.instagram.com/p/Cabc123_x/embed/");
    expect(buildEmbed("X", "123", "https://x.com/a/status/123")).toBeNull();
  });
  it("refuses ids that could change the URL", () => {
    expect(buildEmbed("YOUTUBE", 'x"><script>', "")).toBeNull();
    expect(buildEmbed("YOUTUBE", "abc/../../evil", "")).toBeNull();
    expect(buildEmbed("TIKTOK", "12345?x=1", "")).toBeNull();
  });
  it("the web app's frame policy lists exactly the embed origins", () => {
    const config = readFileSync(new URL("../../apps/web/next.config.ts", import.meta.url), "utf8");
    const listed = /const EMBED_ORIGINS = \[(.*?)\];/s.exec(config)![1]!.match(/https:\/\/[^"]+/g);
    expect(listed).toEqual([...EMBED_ORIGINS]);
    expect(config).toContain("frame-src 'self' ${EMBED_ORIGINS.join(\" \")}");
  });
  it("every embed loads from an allow-listed origin", () => {
    const sources = [buildEmbed("YOUTUBE", "jNQXAC9IVRw", ""), buildEmbed("TIKTOK", "6718335390845095173", ""), buildEmbed("INSTAGRAM", "Cabc123_x", "https://www.instagram.com/reel/Cabc123_x/"), buildEmbed("FACEBOOK", "1", "https://www.facebook.com/reel/1")];
    for (const embed of sources) expect(EMBED_ORIGINS).toContain(new URL(embed!.src).origin);
  });
});

describe("adapters", () => {
  const ref = { platform: "YOUTUBE" as const, externalId: "jNQXAC9IVRw", canonicalUrl: "https://www.youtube.com/watch?v=jNQXAC9IVRw" };
  it("reads metadata and orientation from oEmbed", async () => {
    const fetchImpl: FetchLike = async (url) => {
      expect(new URL(url).hostname).toBe("www.youtube.com");
      return reply(200, { title: "Me at the zoo", author_name: "jawed", author_url: "https://www.youtube.com/@jawed", thumbnail_url: "https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg", width: 113, height: 200 });
    };
    const metadata = await createAdapters(off, fetchImpl).YOUTUBE.fetchMetadata!(ref);
    expect(metadata).toMatchObject({ availability: "AVAILABLE", embeddable: true, title: "Me at the zoo", authorName: "jawed", height: 200 });
  });
  it("drops a thumbnail from an unexpected host", async () => {
    const fetchImpl: FetchLike = async () => reply(200, { title: "x", thumbnail_url: "https://evil.example/a.jpg" });
    expect((await createAdapters(off, fetchImpl).YOUTUBE.fetchMetadata!(ref)).thumbnailUrl).toBeNull();
  });
  it("tells removed, embedding-disabled and transient failures apart", async () => {
    const run = (status: number) => createAdapters(off, async () => reply(status)).YOUTUBE.fetchMetadata!(ref);
    await expect(run(404)).resolves.toMatchObject({ availability: "UNAVAILABLE" });
    await expect(run(400)).resolves.toMatchObject({ availability: "UNAVAILABLE" });
    await expect(run(401)).resolves.toMatchObject({ availability: "AVAILABLE", embeddable: false });
    await expect(run(503)).rejects.toBeInstanceOf(TransientPlatformError);
    await expect(run(429)).rejects.toBeInstanceOf(RateLimitedError);
  });
  it("offers statistics only when a key is configured, and keeps hidden counts as null", async () => {
    expect(createAdapters(off, async () => reply(200)).YOUTUBE.fetchStats).toBeUndefined();
    const on = { ...off, youtubeApiKey: "k", youtubeStatsEnabled: true };
    const fetchImpl: FetchLike = async (url) => {
      expect(new URL(url).hostname).toBe("www.googleapis.com");
      return reply(200, { items: [{ statistics: { viewCount: "15000", commentCount: "12" }, contentDetails: { duration: "PT58S" }, snippet: { publishedAt: "2026-11-01T10:00:00Z" }, status: { embeddable: true } }] });
    };
    const stats = await createAdapters(on, fetchImpl).YOUTUBE.fetchStats!(ref);
    expect(stats).toMatchObject({ views: 15000n, likes: null, comments: 12n, durationSeconds: 58 });
    await expect(createAdapters(on, async () => reply(403, { error: { errors: [{ reason: "quotaExceeded" }] } })).YOUTUBE.fetchStats!(ref)).rejects.toBeInstanceOf(RateLimitedError);
  });
  it("platforms without a credential-free route have no adapter methods", () => {
    const adapters = createAdapters(off, async () => reply(200));
    expect(adapters.INSTAGRAM.fetchMetadata).toBeUndefined();
    expect(adapters.X.fetchStats).toBeUndefined();
  });
  it("parses ISO durations", () => {
    expect(parseIsoDuration("PT1M5S")).toBe(65);
    expect(parseIsoDuration("PT2H")).toBe(7200);
    expect(parseIsoDuration("nonsense")).toBeNull();
  });
});

describe("capability registry", () => {
  it("does not claim what the deployment cannot do", () => {
    const caps = platformCapabilities(off);
    expect(caps.YOUTUBE.playback.status).toBe("ACTIVE");
    expect(caps.YOUTUBE.publicStats.status).toBe("NEEDS_CREDENTIALS");
    expect(caps.INSTAGRAM.analytics.status).toBe("NEEDS_ACCOUNT");
    expect(caps.X.playback.status).toBe("UNSUPPORTED");
    expect(platformCapabilities({ ...off, youtubeApiKey: "k", youtubeStatsEnabled: true }).YOUTUBE.publicStats.status).toBe("ACTIVE");
  });
});
