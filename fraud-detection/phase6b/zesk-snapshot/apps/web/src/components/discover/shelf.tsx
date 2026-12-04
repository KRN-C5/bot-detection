"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { InfoTip } from "@/components/os/tooltip";
import { cn } from "@/lib/utils";

/**
 * A horizontal row of campaigns: native scroll with snap, edge fades, and arrow buttons
 * that page by the visible width. Arrows hide on touch, where swiping is the control.
 */
export function Shelf({
  id,
  title,
  tip,
  href,
  children,
  className,
  wide = false,
}: {
  id: string;
  title: string;
  /** Explains what the section contains; shown on hover or focus. */
  tip?: string | undefined;
  href?: string | undefined;
  children: React.ReactNode;
  className?: string | undefined;
  wide?: boolean;
}) {
  const track = React.useRef<HTMLDivElement>(null);
  const [edges, setEdges] = React.useState({ start: true, end: false });

  const measure = React.useCallback(() => {
    const element = track.current;
    if (!element) return;
    setEdges({
      start: element.scrollLeft <= 2,
      end: element.scrollLeft + element.clientWidth >= element.scrollWidth - 2,
    });
  }, []);

  React.useEffect(() => {
    measure();
    const element = track.current;
    if (!element) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure]);

  const page = (direction: 1 | -1) => {
    const element = track.current;
    if (element) element.scrollBy({ left: direction * element.clientWidth * 0.86, behavior: "smooth" });
  };

  return (
    <section className={cn("shelf2", wide && "shelf2-wide", className)} aria-labelledby={`${id}-title`}>
      <header className="shelf2-head">
        <div className="os-headrow">
          <h2 id={`${id}-title`} className="os-section-title">
            {title}
          </h2>
          {tip ? <InfoTip label={tip} /> : null}
        </div>
        <div className="shelf2-controls">
          {href ? (
            <a href={href} className="shelf2-all">
              See all
            </a>
          ) : null}
          <button type="button" className="shelf2-arrow" aria-label={`Scroll ${title} back`} disabled={edges.start} onClick={() => page(-1)}>
            <ChevronLeft size={15} aria-hidden />
          </button>
          <button type="button" className="shelf2-arrow" aria-label={`Scroll ${title} forward`} disabled={edges.end} onClick={() => page(1)}>
            <ChevronRight size={15} aria-hidden />
          </button>
        </div>
      </header>
      <div className="shelf2-viewport" data-start={edges.start || undefined} data-end={edges.end || undefined}>
        <div ref={track} className="shelf2-track" onScroll={measure} tabIndex={0} role="group" aria-label={title}>
          {children}
        </div>
      </div>
    </section>
  );
}
