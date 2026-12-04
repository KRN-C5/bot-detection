"use client";

import * as React from "react";
import { campaignFrames, coverName, slugIndex } from "@/lib/campaign-art";
import { cn } from "@/lib/utils";

/**
 * Living covers.
 *
 * Every cover has one motion style, chosen from its slug so a campaign always moves the
 * same way and neighbours rarely match. A single scheduler decides which covers move:
 * only covers on screen are candidates, a few run at a time, and each runs one cycle
 * before handing over. Nothing runs when the tab is hidden, when the system asks for
 * reduced motion, or on a data-saver connection.
 */
const STYLES = ["pan", "fade", "reveal", "drift", "push"] as const;
type Style = (typeof STYLES)[number];

const CYCLE_MS: Record<Style, number> = { pan: 7000, fade: 5600, reveal: 5200, drift: 6400, push: 6000 };
const TICK_MS = 1300;

const visible = new Set<HTMLElement>();
const active = new Set<HTMLElement>();
const lastRun = new WeakMap<HTMLElement, number>();
let observer: IntersectionObserver | null = null;
let timer: number | null = null;
let reduced: MediaQueryList | null = null;

function budget(): number {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (reduced?.matches || connection?.saveData) return 0;
  const cores = navigator.hardwareConcurrency ?? 4;
  return cores <= 4 ? 2 : visible.size > 18 ? 5 : 4;
}

function stop(element: HTMLElement) {
  active.delete(element);
  delete element.dataset.live;
}

function start(element: HTMLElement) {
  const style = element.dataset.motion as Style;
  // Alternate frames load only when a cover is first chosen, never up front.
  const alt = element.querySelector<HTMLImageElement>("img[data-alt-src]");
  const run = () => {
    if (!visible.has(element)) return;
    active.add(element);
    lastRun.set(element, performance.now());
    element.dataset.live = "on";
    window.setTimeout(() => stop(element), CYCLE_MS[style]);
  };
  if (alt && !alt.src) {
    alt.addEventListener("load", run, { once: true });
    alt.src = alt.dataset.altSrc!;
  } else {
    run();
  }
}

function tick() {
  if (document.hidden) return;
  const limit = budget();
  if (limit === 0 || active.size >= limit) return;
  const now = performance.now();
  let best: HTMLElement | null = null;
  let bestAge = -1;
  for (const element of visible) {
    if (active.has(element)) continue;
    // Longest-idle first, with a little noise so a grid does not animate in reading order.
    const age = now - (lastRun.get(element) ?? -20_000 * Math.random()) + Math.random() * 4000;
    if (age > bestAge) {
      bestAge = age;
      best = element;
    }
  }
  if (best && now - (lastRun.get(best) ?? -Infinity) > 9000) start(best);
}

function register(element: HTMLElement) {
  if (!observer) {
    reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const target = entry.target as HTMLElement;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) visible.add(target);
          else {
            visible.delete(target);
            if (active.has(target)) stop(target);
          }
        }
      },
      { threshold: [0, 0.6] },
    );
  }
  observer.observe(element);
  timer ??= window.setInterval(tick, TICK_MS);
  return () => {
    observer?.unobserve(element);
    visible.delete(element);
    stop(element);
    if (visible.size === 0 && timer !== null && document.querySelectorAll("[data-living-cover]").length <= 1) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}

export function LivingCover({
  slug,
  category,
  coverImageUrl,
  artwork,
  className,
  priority = false,
  transition = true,
  children,
}: {
  slug: string;
  category?: string | null | undefined;
  coverImageUrl?: string | null | undefined;
  /** Overrides the poster, e.g. a collection image. */
  artwork?: string | undefined;
  className?: string | undefined;
  priority?: boolean;
  /** Carries the cover into the campaign page as a shared element. */
  transition?: boolean;
  children?: React.ReactNode;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const frames = campaignFrames({ slug, category, coverImageUrl });
  const style = STYLES[slugIndex(slug, STYLES.length)]!;
  const needsAlt = style === "fade" || style === "reveal";

  React.useEffect(() => {
    const element = ref.current;
    return element ? register(element) : undefined;
  }, []);

  // Hover depth: the image leans a few pixels toward the pointer. Fine pointers only.
  const onMove = (event: React.PointerEvent<HTMLSpanElement>) => {
    if (event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--tilt-x", String((event.clientX - box.left) / box.width - 0.5));
    event.currentTarget.style.setProperty("--tilt-y", String((event.clientY - box.top) / box.height - 0.5));
  };

  return (
    <span
      ref={ref}
      className={cn("cover", className)}
      data-living-cover
      data-motion={style}
      onPointerMove={onMove}
      onPointerLeave={(event) => {
        event.currentTarget.style.removeProperty("--tilt-x");
        event.currentTarget.style.removeProperty("--tilt-y");
      }}
    >
      <img
        className="cover-base"
        src={artwork ?? frames[0]}
        width={800}
        height={500}
        alt=""
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        {...(priority ? { fetchPriority: "high" as const } : {})}
        style={transition ? { viewTransitionName: coverName(slug) } : undefined}
      />
      {needsAlt && frames[1] ? <img className="cover-alt" data-alt-src={frames[1]} width={800} height={500} alt="" decoding="async" /> : null}
      {children}
    </span>
  );
}
