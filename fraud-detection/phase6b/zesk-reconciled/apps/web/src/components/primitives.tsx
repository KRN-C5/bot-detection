"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import * as LabelPrimitive from "@radix-ui/react-label";
import { cva, type VariantProps } from "class-variance-authority";
import { Check, Circle, Clock, Info, X } from "lucide-react";
import { cn, humanize, rupees, rupeesCompact } from "@/lib/utils";
import { NativeSelect } from "./os/select";

const buttonStyles = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-[1em] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-press)]",
        gold: "bg-accent text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-press)]",
        dark: "bg-ink text-paper hover:bg-ink-soft",
        outline: "border border-line-2 bg-transparent text-ink hover:bg-paper-3",
        outlineDark: "border border-line-2 bg-transparent text-ink hover:bg-paper-3",
        ghost: "text-ink hover:bg-paper-3",
        light: "bg-paper-3 text-ink hover:bg-[var(--surface-3)]",
        subtle: "bg-gold-pale text-gold-deep hover:bg-[var(--surface-3)]",
        danger: "bg-[var(--danger-solid)] text-white hover:brightness-95",
      },
      size: {
        xs: "h-7 gap-1.5 px-2.5 text-xs",
        sm: "h-8 gap-1.5 px-3 text-[0.8125rem]",
        md: "h-9 px-4",
        lg: "h-10 px-5 text-[0.9375rem]",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: { variant: "dark", size: "md" },
  },
);
export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonStyles> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp data-variant={variant ?? "dark"} data-size={size ?? "md"} className={cn("z-button", buttonStyles({ variant, size }), className)} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

const badgeStyles = cva(
  "product-badge inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-px text-xs font-semibold",
  {
    variants: {
      tone: {
        neutral: "bg-paper-3 text-muted",
        dark: "bg-paper-3 text-ink",
        gold: "bg-gold-pale text-gold-deep",
        green: "bg-[var(--success-bg)] text-success",
        blue: "bg-[var(--info-bg)] text-[var(--info-text)]",
        purple: "bg-gold-pale text-gold-deep",
        red: "bg-[var(--danger-bg)] text-danger",
        amber: "bg-[var(--warning-bg)] text-warning",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);
export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeStyles> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span data-tone={tone} className={cn(badgeStyles({ tone }), className)} {...props} />;
}

const STATUS_TONE: Record<string, BadgeProps["tone"]> = {
  ACTIVE: "green",
  APPROVED: "green",
  AVAILABLE: "green",
  SUCCEEDED: "green",
  PAID: "green",
  VERIFIED: "green",
  POSTED: "green",
  PENDING_REVIEW: "amber",
  VERIFICATION_REQUIRED: "blue",
  PENDING: "amber",
  PROCESSING: "blue",
  REQUESTED: "amber",
  DRAFT: "neutral",
  CLOSED: "neutral",
  REJECTED: "red",
  FAILED: "red",
  SUSPENDED: "red",
  CANCELLED: "red",
  OPEN: "blue",
  FUNDING_REQUIRED: "amber",
  NEEDS_CHANGES: "amber",
  WITHDRAWN: "neutral",
  INVALIDATED: "red",
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const tone = STATUS_TONE[status] ?? "neutral";
  const Icon = ({ green: Check, amber: Clock, red: X, blue: Info } as Partial<Record<string, typeof Check>>)[tone] ?? Circle;
  return (
    <Badge tone={tone} className={className}>
      <Icon size={12} aria-hidden strokeWidth={2.5} />
      {humanize(status)}
    </Badge>
  );
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("app-card", className)} {...props} />;
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex items-start justify-between gap-4 p-5 pb-0", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("text-sm font-semibold tracking-tight text-ink", className)} {...props} />;
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("mt-1 text-xs leading-relaxed text-muted", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5", className)} {...props} />;
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input ref={ref} className={cn("app-input", className)} {...props} />
  ),
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn("app-input min-h-28 resize-y", className)} {...props} />
));
Textarea.displayName = "Textarea";

/** Every select in Zesk renders the shared list surface; the native element stays hidden for forms. */
export const Select = NativeSelect;

export const Label = React.forwardRef<
  React.ComponentRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root
    ref={ref}
    className={cn("mb-1.5 block text-[0.8125rem] font-semibold text-ink", className)}
    {...props}
  />
));
Label.displayName = "Label";

export function FieldError({ message, id }: { message?: string | undefined; id?: string }) {
  if (!message) return null;
  return <p role="alert" id={id} className="mt-1.5 text-xs text-danger">{message}</p>;
}

export function Progress({ value, className, label = "Budget allocated" }: { value: number; className?: string; label?: string }) {
  const safe = Math.min(100, Math.max(0, value));
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-line-light", className)}
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(safe)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="h-full rounded-full bg-gold origin-left transition-transform duration-300" style={{ transform: `scaleX(${safe / 100})` }} />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton rounded-lg", className)} />;
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("empty-state rounded-2xl border border-dashed border-line-2 px-6 py-12 text-center", className)}>
      <p className="text-base font-semibold text-ink">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{description}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function DemoTag({ className }: { className?: string }) {
  return (
    <Badge tone="neutral" className={className}>
      Demo
    </Badge>
  );
}

export function Money({
  minor,
  className,
  compact = false,
}: {
  minor: string | bigint;
  className?: string;
  compact?: boolean;
}) {
  return <span className={cn("tabular-nums", className)}>{compact ? rupeesCompact(minor) : rupees(minor)}</span>;
}
