"use client";

import * as React from "react";
import { CircleSlash, ExternalLink, Film, Loader2, Play, RotateCw, Square } from "lucide-react";
import { PLATFORM_NAMES, PlatformIcon } from "@/components/os/platform-icon";
import { Listbox } from "@/components/os/select";
import { Tip } from "@/components/os/tooltip";
import type { EmbedConfig, VideoState } from "@/lib/workspace";
import { cn } from "@/lib/utils";

/**
 * The one video player in Zesk. It shows a still first and mounts the platform's own
 * embedded player only when asked, so a page of posts loads no third-party code until
 * someone presses play.
 *
 * The embed URL comes from the server, built from a validated post id. Playback controls
 * are the platform's own, inside its frame; nothing is drawn over them. Around the frame
 * Zesk adds only what the platform allows from outside: stop, speed (YouTube), and a link
 * to the original post.
 */

/** Only one player plays at a time, anywhere on the page. */
let stopActive: (() => void) | null = null;

const SPEEDS = ["0.5", "0.75", "1", "1.25", "1.5", "2"].map((value) => ({ value, label: `${value}×` }));

const FALLBACK: Record<Exclude<VideoState, "PLAYABLE">, { title: string; body: string; icon: typeof Film }> = {
  UNAVAILABLE: { title: "Video unavailable", body: "The platform reports this post as removed or private.", icon: CircleSlash },
  EMBED_DISABLED: { title: "Plays on the platform only", body: "The owner turned off embedding for this post.", icon: Film },
  DEMO: { title: "Demo post", body: "Demo campaigns use placeholder links, so there is no video to play.", icon: Film },
  NO_PLAYER: { title: "Opens on the platform", body: "This platform has no embedded player.", icon: Film },
  UNCHECKED: { title: "Not checked yet", body: "The platform has not confirmed this post yet.", icon: Film },
};

function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function send(frame: HTMLIFrameElement | null, embed: EmbedConfig, command: "pause" | "rate", value?: number) {
  const target = frame?.contentWindow;
  if (!target || !embed.commands) return;
  const origin = new URL(embed.src).origin;
  if (embed.commands === "youtube") {
    target.postMessage(JSON.stringify({ event: "command", func: command === "pause" ? "pauseVideo" : "setPlaybackRate", args: command === "rate" ? [value] : [] }), origin);
  } else if (command === "pause") {
    target.postMessage({ type: "pause", "x-tiktok-player": true }, origin);
  }
}

export interface UniversalPlayerProps {
  platform: string;
  url: string;
  state: VideoState;
  embed: EmbedConfig | null;
  posterUrl: string | null;
  title: string | null;
  author?: string | null;
  durationSeconds?: number | null;
  orientation: "portrait" | "landscape";
  /** Ask the platform again. Shown on the fallback panel when given. */
  onRetry?: (() => void) | undefined;
  retrying?: boolean;
  className?: string;
}

export function UniversalPlayer({ platform, url, state, embed, posterUrl, title, author, durationSeconds, orientation, onRetry, retrying = false, className }: UniversalPlayerProps) {
  const [playing, setPlaying] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [posterFailed, setPosterFailed] = React.useState(false);
  const [speed, setSpeed] = React.useState("1");
  const frameRef = React.useRef<HTMLIFrameElement>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const playRef = React.useRef<HTMLButtonElement>(null);
  // "Shorts" only fits a vertical YouTube video.
  const platformName = platform === "YOUTUBE" && orientation === "landscape" ? "YouTube" : (PLATFORM_NAMES[platform] ?? platform);
  const canPlay = state === "PLAYABLE" && embed !== null;

  const stop = React.useCallback(() => {
    setPlaying(false);
    setLoaded(false);
    setSpeed("1");
  }, []);

  const play = () => {
    if (!canPlay) return;
    stopActive?.();
    stopActive = stop;
    setPlaying(true);
  };

  // A different post, or a post that stopped being playable: back to the still.
  React.useEffect(() => stop, [embed?.src, stop]);
  React.useEffect(
    () => () => {
      if (stopActive === stop) stopActive = null;
    },
    [stop],
  );

  // Pause when the tab is hidden or the player scrolls away. Players that accept commands are
  // paused in place; the others are returned to the still, which is the only way to silence them.
  React.useEffect(() => {
    if (!playing || !embed) return;
    const halt = () => (embed.commands ? send(frameRef.current, embed, "pause") : stop());
    const onVisibility = () => document.hidden && halt();
    document.addEventListener("visibilitychange", onVisibility);
    const observer = new IntersectionObserver(([entry]) => entry && entry.intersectionRatio < 0.25 && halt(), { threshold: [0, 0.25] });
    if (rootRef.current) observer.observe(rootRef.current);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      observer.disconnect();
    };
  }, [playing, embed, stop]);

  const fallback = canPlay ? null : FALLBACK[state === "PLAYABLE" ? "NO_PLAYER" : state];
  const showPoster = posterUrl && !posterFailed;

  return (
    <div ref={rootRef} className={cn("vp", className)} data-orientation={orientation} data-playing={playing || undefined}>
      <div className="vp-frame">
        {showPoster ? <img className="vp-poster-img" src={posterUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setPosterFailed(true)} data-dim={!canPlay || undefined} /> : <div className="vp-blank" aria-hidden />}

        {canPlay && !playing ? (
          <button ref={playRef} type="button" className="vp-play" onClick={play} aria-label={`Play ${title ?? "video"} from ${platformName}`}>
            <span className="vp-play-glyph" aria-hidden>
              <Play size={20} fill="currentColor" strokeWidth={0} />
            </span>
          </button>
        ) : null}

        {canPlay && playing && embed ? (
          <>
            {!loaded ? (
              <span className="vp-loading" role="status">
                <Loader2 size={18} className="animate-spin" aria-hidden />
                <span className="sr-only">Loading the {platformName} player</span>
              </span>
            ) : null}
            <iframe
              ref={frameRef}
              className="vp-embed"
              data-loaded={loaded || undefined}
              src={embed.src}
              title={`${title ?? "Video"} on ${platformName}`}
              allow={embed.allow}
              allowFullScreen
              loading="eager"
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
              onLoad={() => setLoaded(true)}
            />
          </>
        ) : null}

        {fallback ? (
          <div className="vp-fallback" role="group" aria-label={fallback.title}>
            <fallback.icon size={22} aria-hidden strokeWidth={1.75} />
            <p className="vp-fallback-title">{fallback.title}</p>
            <p className="vp-fallback-body">{fallback.body}</p>
            <div className="vp-fallback-actions">
              <a className="vp-link" href={url} target="_blank" rel="noopener noreferrer nofollow">
                View original <ExternalLink size={12} aria-hidden />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
              {onRetry && state !== "NO_PLAYER" ? (
                <button type="button" className="vp-link" onClick={onRetry} disabled={retrying}>
                  <RotateCw size={12} aria-hidden className={retrying ? "animate-spin" : undefined} /> {state === "DEMO" || state === "UNCHECKED" ? "Check" : "Retry"}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {!playing && durationSeconds ? <span className="vp-duration tabular-nums">{duration(durationSeconds)}</span> : null}
      </div>

      <div className="vp-bar">
        <span className="vp-source">
          <PlatformIcon platform={platform} size={14} tone />
          <span className="vp-source-text">
            <span className="vp-title">{title ?? platformName}</span>
            <span className="vp-sub">{title ? `${platformName}${author ? ` · ${author}` : ""}` : (author ?? "Original post")}</span>
          </span>
        </span>
        <span className="vp-tools">
          {playing && embed?.speedControl ? (
            <Listbox
              aria-label="Playback speed"
              size="sm"
              className="vp-speed"
              value={speed}
              onValueChange={(next) => {
                setSpeed(next);
                send(frameRef.current, embed, "rate", Number(next));
              }}
              options={SPEEDS}
            />
          ) : null}
          {playing ? (
            <Tip label="Stop">
              <button
                type="button"
                className="icon-button"
                aria-label="Stop and close the player"
                onClick={() => {
                  stop();
                  requestAnimationFrame(() => playRef.current?.focus());
                }}
              >
                <Square size={13} aria-hidden fill="currentColor" strokeWidth={0} />
              </button>
            </Tip>
          ) : null}
          <Tip label={`Open on ${platformName}`}>
            <a className="icon-button" href={url} target="_blank" rel="noopener noreferrer nofollow" aria-label={`Open the original post on ${platformName} (new tab)`}>
              <ExternalLink size={14} aria-hidden />
            </a>
          </Tip>
        </span>
      </div>
    </div>
  );
}
