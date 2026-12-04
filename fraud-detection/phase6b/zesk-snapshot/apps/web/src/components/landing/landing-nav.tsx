"use client";

import * as React from "react";
import Link from "next/link";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Menu, X } from "lucide-react";
import { useAuth } from "@/components/providers";

const LINKS = [
  { href: "/discover", label: "Discover", key: "discover" },
  { href: "/creators", label: "For Creators", key: "creators" },
  { href: "/#brands", label: "For Brands", key: "brands" },
  { href: "/agencies", label: "Agencies", key: "agencies" },
  { href: "/pricing", label: "Pricing", key: "resources" },
] as const;

export type LandingSection = (typeof LINKS)[number]["key"] | "book" | "home";

/**
 * Public navigation. Three states, chosen from scroll position:
 *   top    transparent over the hero
 *   hero   a solid crimson bar while the hero (and its photograph) is behind it
 *   past   an ivory bar for the rest of the page
 * The bar is always reachable, and the two scrolled states are opaque so the
 * links stay legible over any section.
 */
export function LandingNav({ current }: { current: LandingSection }) {
  const { user, loading } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [state, setState] = React.useState<"top" | "hero" | "past">("top");

  React.useEffect(() => {
    const hero = document.getElementById("top");
    let past = false;
    let frame = 0;
    const update = () => {
      frame = 0;
      setState(past ? "past" : window.scrollY > 24 ? "hero" : "top");
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    const observer = hero
      ? new IntersectionObserver(
          ([entry]) => {
            past = !entry?.isIntersecting;
            schedule();
          },
          { rootMargin: "-72px 0px 0px 0px" },
        )
      : null;
    if (hero) observer?.observe(hero);
    else past = true;
    window.addEventListener("scroll", schedule, { passive: true });
    update();
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const isBrand = user?.activeWorkspace?.type === "BRAND";
  const primary = user
    ? isBrand
      ? { href: "/brand/new", label: "Launch a campaign" }
      : { href: "/discover", label: "Open Zesk" }
    : { href: "/register", label: "Get started" };

  return (
    <header className="lnav" data-state={state}>
      <div className="lnav-bar">
        <Link href="/" className="lnav-logo" aria-label="Zesk home">
          Zesk
        </Link>

        <nav className="lnav-links" aria-label="Primary">
          {LINKS.map((link) => (
            <Link
              key={link.key}
              href={link.href}
              className="lnav-link"
              aria-current={current === link.key ? "page" : undefined}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="lnav-account">
          {loading ? null : (
            <>
              {user ? null : (
                <Link className="lnav-link lnav-signin" href="/login">
                  Sign in
                </Link>
              )}
              <Link className="lnav-cta" href={primary.href}>
                {primary.label}
              </Link>
            </>
          )}
        </div>

        <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
          <DialogPrimitive.Trigger asChild>
            <button type="button" className="lnav-menu" aria-label="Open menu">
              <Menu aria-hidden size={22} />
            </button>
          </DialogPrimitive.Trigger>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Content className="zesk-landing lnav-sheet" aria-describedby={undefined}>
              <div className="lnav-sheet-head">
                <DialogPrimitive.Title className="lnav-logo">Zesk</DialogPrimitive.Title>
                <DialogPrimitive.Close className="lnav-menu" aria-label="Close menu">
                  <X aria-hidden size={22} />
                </DialogPrimitive.Close>
              </div>
              <nav aria-label="Menu">
                {LINKS.map((link) => (
                  <Link
                    key={link.key}
                    href={link.href}
                    aria-current={current === link.key ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
              <div className="lnav-sheet-actions">
                <Link className="z-btn z-btn-cream" href={primary.href}>
                  {primary.label}
                </Link>
                {user ? null : (
                  <Link className="z-btn z-btn-line" href="/login">
                    Sign in
                  </Link>
                )}
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      </div>
    </header>
  );
}
