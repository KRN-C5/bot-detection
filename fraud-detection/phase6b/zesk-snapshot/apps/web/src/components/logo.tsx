import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * The Zesk wordmark, set in the brand face. It keeps its red in the product so the
 * identity survives a neutral interface; `tone` overrides that on coloured grounds.
 */
export function Logo({
  tone = "brand",
  href = "/",
  className,
}: {
  tone?: "brand" | "cream" | "ink";
  href?: string;
  className?: string;
  /** @deprecated use tone */
  dark?: boolean;
}) {
  return (
    <Link href={href} aria-label="Zesk home" data-tone={tone} className={cn("zesk-wordmark", className)}>
      Zesk
    </Link>
  );
}
