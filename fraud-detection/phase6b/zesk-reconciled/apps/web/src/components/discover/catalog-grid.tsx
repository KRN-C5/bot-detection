"use client";

import * as React from "react";
import type { PublicCampaign } from "@clipx/contracts";
import { CampaignCard } from "@/components/campaign-card";
import { api } from "@/lib/api";

interface Page {
  items: PublicCampaign[];
  total: number;
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * The full catalog, loaded a page at a time. The first page is rendered on the server;
 * later pages load as the reader nears the end, with a button as the fallback and for
 * keyboard users. Cards already on screen never re-render when a page arrives.
 */
export function CatalogGrid({
  initial,
  query,
  pageSize,
}: {
  initial: Page;
  /** The filter query string this grid was rendered for. A new string resets the list. */
  query: string;
  pageSize: number;
}) {
  const [pages, setPages] = React.useState<PublicCampaign[][]>([initial.items]);
  const [cursor, setCursor] = React.useState<string | null>(initial.nextCursor);
  const [state, setState] = React.useState<"idle" | "loading" | "error">("idle");
  const sentinel = React.useRef<HTMLDivElement>(null);
  const busy = React.useRef(false);

  React.useEffect(() => {
    setPages([initial.items]);
    setCursor(initial.nextCursor);
    setState("idle");
  }, [initial, query]);

  // Automatic loading answers a scroll, one page per scroll. Without this, a page that has not
  // laid out yet (cards still without height) keeps the footer in range and every page loads at once.
  const scrolled = React.useRef(false);
  React.useEffect(() => {
    const arm = () => {
      scrolled.current = true;
    };
    window.addEventListener("scroll", arm, { passive: true });
    return () => window.removeEventListener("scroll", arm);
  }, []);

  const loadMore = React.useCallback(async () => {
    if (!cursor || busy.current) return;
    busy.current = true;
    scrolled.current = false;
    setState("loading");
    try {
      const params = new URLSearchParams(query);
      params.set("limit", String(pageSize));
      params.set("cursor", cursor);
      const page = await api<Page>(`/campaigns?${params.toString()}`);
      setPages((current) => [...current, page.items]);
      setCursor(page.nextCursor);
      setState("idle");
    } catch {
      setState("error");
    } finally {
      busy.current = false;
    }
  }, [cursor, query, pageSize]);

  React.useEffect(() => {
    const element = sentinel.current;
    if (!element || !cursor) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (scrolled.current && entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [cursor, loadMore]);

  const shown = pages.reduce((sum, page) => sum + page.length, 0);

  return (
    <>
      <div className="cgrid">
        {pages.map((page, pageIndex) => (
          <CatalogPage key={pageIndex} items={page} first={pageIndex === 0} />
        ))}
        {state === "loading"
          ? Array.from({ length: 5 }, (_, index) => (
              <div key={`skeleton-${index}`} className="ccard ccard-skeleton" aria-hidden>
                <span className="skeleton ccard-cover" />
                <span className="ccard-body">
                  <span className="skeleton h-3 w-1/2 rounded" />
                  <span className="skeleton h-4 w-4/5 rounded" />
                  <span className="skeleton h-3 w-1/3 rounded" />
                </span>
              </div>
            ))
          : null}
      </div>
      <div ref={sentinel} className="cgrid-foot" aria-live="polite">
        {state === "error" ? (
          <button type="button" className="cgrid-more" onClick={() => void loadMore()}>
            Could not load more. Try again
          </button>
        ) : cursor ? (
          <button type="button" className="cgrid-more" onClick={() => void loadMore()} disabled={state === "loading"}>
            {state === "loading" ? "Loading…" : `Show more · ${shown} of ${initial.total}`}
          </button>
        ) : shown > pageSize ? (
          <span className="cgrid-end">All {shown} campaigns shown</span>
        ) : null}
      </div>
    </>
  );
}

const CatalogPage = React.memo(function CatalogPage({ items, first }: { items: PublicCampaign[]; first: boolean }) {
  return (
    <>
      {items.map((campaign, index) => (
        <CampaignCard key={campaign.id} campaign={campaign} headingLevel={3} priority={first && index < 5} />
      ))}
    </>
  );
});
