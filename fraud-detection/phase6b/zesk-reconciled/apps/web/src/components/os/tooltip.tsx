"use client";

import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";

/** One provider for the app: a short open delay, and instant hand-off between neighbouring tips. */
export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={320} skipDelayDuration={240}>
      {children}
    </TooltipPrimitive.Provider>
  );
}

interface TipProps {
  /** The caption. Keep it to one short line; essential information never lives only here. */
  label: React.ReactNode;
  children: React.ReactElement;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  className?: string;
}

/** Wraps a focusable element and shows a small caption on hover and keyboard focus. */
export function Tip({ label, children, side = "top", align = "center", className }: TipProps) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content side={side} align={align} sideOffset={6} collisionPadding={8} className={cn("os-tip", className)}>
          {label}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/**
 * A title with its explanation tucked behind a small info glyph. Hover or focus shows the caption;
 * on touch, a tap toggles it, because touch has no hover.
 */
export function InfoTip({ label, className, size = 13 }: { label: React.ReactNode; className?: string; size?: number }) {
  const [open, setOpen] = React.useState(false);
  return (
    <TooltipPrimitive.Root open={open} onOpenChange={setOpen}>
      <TooltipPrimitive.Trigger asChild>
        <button
          type="button"
          className={cn("os-infotip", className)}
          aria-label="More information"
          onClick={(event) => {
            event.preventDefault();
            setOpen((value) => !value);
          }}
        >
          <Info size={size} aria-hidden strokeWidth={2} />
        </button>
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content side="top" sideOffset={6} collisionPadding={8} className="os-tip">
          {label}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/** A section or metric title followed by its optional caption. */
export function TitleTip({
  as: Tag = "h2",
  children,
  tip,
  className,
  id,
}: {
  as?: "h1" | "h2" | "h3" | "span" | "p";
  children: React.ReactNode;
  tip?: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <Tag id={id} className={cn("os-titletip", className)}>
      <span>{children}</span>
      {tip ? <InfoTip label={tip} /> : null}
    </Tag>
  );
}
