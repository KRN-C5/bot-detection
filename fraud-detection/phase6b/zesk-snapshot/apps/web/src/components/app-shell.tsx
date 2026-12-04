"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { useAuth } from "@/components/providers";
import { Button, Card } from "@/components/ui";
import { InfoTip } from "@/components/os/tooltip";

type Section = "creator" | "brand" | "admin";

/**
 * The frame every signed-in page sits in: it guards the route by role, then
 * renders the page heading and its actions. The sidebar and top bar come from
 * the (product) layout, so they persist while this content changes.
 */
export function AppShell({
  section,
  title,
  subtitle,
  actions,
  children,
}: {
  section: Section;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  React.useEffect(() => {
    if (!loading && !user) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [loading, user, pathname, router]);

  if (loading) {
    return (
      <div className="page" aria-busy="true">
        <p className="sr-only" role="status">
          Opening your workspace…
        </p>
        <div className="skeleton h-9 w-56 rounded-lg" />
        <div className="skeleton mt-3 h-4 w-80 max-w-full rounded" />
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="skeleton h-28 rounded-2xl" />
          <div className="skeleton h-28 rounded-2xl" />
          <div className="skeleton h-28 rounded-2xl" />
        </div>
        <div className="skeleton mt-4 h-64 rounded-2xl" />
      </div>
    );
  }

  if (!user) return null;

  const isBrandWorkspace = user.activeWorkspace?.type === "BRAND";
  const denied =
    (section === "admin" && !user.isAdmin) ||
    (section === "brand" && !isBrandWorkspace && !user.isAdmin) ||
    (section === "creator" && isBrandWorkspace && !user.isAdmin);

  if (denied) {
    return (
      <div className="page grid min-h-[60vh] place-items-center">
        <Card className="max-w-md p-8 text-center">
          <h1 className="text-xl font-semibold text-ink">This workspace is for a different role</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            You are signed in as {user.displayName}
            {user.activeWorkspace ? ` in ${user.activeWorkspace.name}` : ""}. Use an account with the
            right role, or head back to the marketplace.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild variant="primary">
              <Link href="/discover">Browse campaigns</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/app/profile">View profile</Link>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <div className="os-headrow">
          {/* The caption sits beside the heading, not inside it, so the heading's name stays clean. */}
          <h1>{title}</h1>
          {subtitle ? <InfoTip label={subtitle} size={15} /> : null}
        </div>
        {actions ? <div className="page-actions">{actions}</div> : null}
      </header>
      <div className="mt-5">{children}</div>
    </div>
  );
}
