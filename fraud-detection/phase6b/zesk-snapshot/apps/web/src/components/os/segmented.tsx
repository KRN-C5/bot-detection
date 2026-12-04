"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * macOS-style segmented control. A single thumb slides under the selected segment,
 * measured from the DOM so labels of any width work. Arrow keys move the selection.
 */
export function Segmented<V extends string>({
  value,
  onChange,
  options,
  label,
  size = "md",
  className,
}: {
  value: V;
  onChange: (value: V) => void;
  options: ReadonlyArray<{ value: V; label: React.ReactNode; count?: number }>;
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const listRef = React.useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = React.useState<{ x: number; w: number } | null>(null);

  React.useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const button = list.querySelector<HTMLElement>(`[data-value="${CSS.escape(value)}"]`);
      if (button) setThumb({ x: button.offsetLeft, w: button.offsetWidth });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [value, options]);

  const move = (delta: number) => {
    const index = options.findIndex((option) => option.value === value);
    const next = options[(index + delta + options.length) % options.length];
    if (next) {
      onChange(next.value);
      listRef.current?.querySelector<HTMLElement>(`[data-value="${CSS.escape(next.value)}"]`)?.focus();
    }
  };

  return (
    <div
      ref={listRef}
      role="radiogroup"
      aria-label={label}
      className={cn("os-seg", size === "sm" && "os-seg-sm", className)}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight" || event.key === "ArrowDown") {
          event.preventDefault();
          move(1);
        } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
          event.preventDefault();
          move(-1);
        }
      }}
    >
      {thumb ? <span aria-hidden className="os-seg-thumb" style={{ transform: `translateX(${thumb.x}px)`, width: thumb.w }} /> : null}
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            data-value={option.value}
            className="os-seg-item"
            onClick={() => onChange(option.value)}
          >
            {option.label}
            {option.count !== undefined ? <span className="os-seg-count">{option.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
