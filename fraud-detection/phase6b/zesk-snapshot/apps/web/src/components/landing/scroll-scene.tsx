"use client";

import { useEffect, useRef, type ElementType, type ReactNode } from "react";
import { usePreferences } from "@/components/preferences";

type Mode = "pin" | "pass";

/**
 * Scroll-linked motion primitive for the landing page.
 *
 * It writes the section's real scroll progress to `--p` (0 to 1) and, when
 * `steps` is set, the current step to `data-step`. CSS does the rest, so there
 * is no timeline to keep in sync and scrolling backwards simply plays in reverse.
 *
 *   pin   progress across a tall section whose child is `position: sticky`
 *   pass  progress while the section travels through the viewport
 *
 * Nothing here moves the page: scrolling stays native. Work happens only while
 * the section is near the viewport, one write per animation frame. With reduced
 * motion the scene is switched off and the stylesheet's resting layout applies.
 */
export function ScrollScene({
  as: Tag = "section",
  mode = "pin",
  steps,
  media,
  className,
  children,
  ...rest
}: {
  as?: ElementType;
  mode?: Mode;
  steps?: number;
  /** Only run while this media query matches, e.g. desktop choreography. */
  media?: string;
  className?: string;
  children: ReactNode;
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const { reducedMotion } = usePreferences();

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const query = media ? window.matchMedia(media) : null;
    let frame = 0;
    let near = false;
    let running = false;
    let observer: IntersectionObserver | null = null;

    const measure = () => {
      frame = 0;
      const rect = element.getBoundingClientRect();
      const viewport = window.innerHeight;
      const raw =
        mode === "pin"
          ? -rect.top / Math.max(1, rect.height - viewport)
          : (viewport * 0.9 - rect.top) / Math.max(1, rect.height + viewport * 0.35);
      const progress = Math.min(1, Math.max(0, raw));
      element.style.setProperty("--p", progress.toFixed(4));
      if (steps) element.dataset.step = String(Math.min(steps - 1, Math.floor(progress * steps)));
    };

    const schedule = () => {
      if (near && !frame) frame = window.requestAnimationFrame(measure);
    };

    const stop = () => {
      if (!running) return;
      running = false;
      observer?.disconnect();
      observer = null;
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      element.style.removeProperty("--p");
      delete element.dataset.step;
      delete element.dataset.scene;
    };

    const start = () => {
      if (running) return;
      running = true;
      element.dataset.scene = "live";
      observer = new IntersectionObserver(
        ([entry]) => {
          near = Boolean(entry?.isIntersecting);
          if (near) measure();
        },
        { rootMargin: "25% 0px" },
      );
      observer.observe(element);
      window.addEventListener("scroll", schedule, { passive: true });
      window.addEventListener("resize", schedule);
      measure();
    };

    const sync = () => {
      if (!reducedMotion && (!query || query.matches)) start();
      else stop();
    };

    sync();
    query?.addEventListener("change", sync);
    return () => {
      query?.removeEventListener("change", sync);
      stop();
    };
  }, [mode, steps, media, reducedMotion]);

  return (
    <Tag ref={ref} className={className} {...rest}>
      {children}
    </Tag>
  );
}

/** Adds `data-in` the first time the element enters the viewport. One-shot. */
export function InView({
  as: Tag = "div",
  className,
  children,
  ...rest
}: {
  as?: ElementType;
  className?: string;
  children: ReactNode;
  id?: string;
  "aria-labelledby"?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const { reducedMotion } = usePreferences();

  useEffect(() => {
    const element = ref.current;
    if (!element || reducedMotion) return;
    if (element.dataset.in !== undefined) return;
    // Armed only once script runs, so the content is never hidden without it.
    element.dataset.armed = "";
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          element.dataset.in = "";
          observer.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      delete element.dataset.armed;
    };
  }, [reducedMotion]);

  return (
    <Tag ref={ref} className={className} {...rest}>
      {children}
    </Tag>
  );
}
