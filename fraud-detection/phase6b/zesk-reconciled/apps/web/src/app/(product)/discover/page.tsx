import type { Metadata } from "next";
import { Suspense } from "react";
import { CampaignCard } from "@/components/campaign-card";
import { DiscoverForYou } from "@/components/discover-for-you";
import { CatalogGrid } from "@/components/discover/catalog-grid";
import { FeaturedRow } from "@/components/discover/featured";
import { Shelf } from "@/components/discover/shelf";
import { DiscoverToolbar } from "@/components/discover/toolbar";
import { TrendingChart } from "@/components/discover/trending";
import { InfoTip } from "@/components/os/tooltip";
import { toQuery } from "@/lib/discover-query";
import { readCatalogPage, readDiscoverFeed } from "@/lib/server-api";

export const metadata: Metadata = {
  title: "Discover campaigns",
  description: "Browse open Zesk campaigns by category, platform, rate and closing date.",
};
export const dynamic = "force-dynamic";

const PAGE_SIZE = 30;

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = toQuery(await searchParams);
  const filtered = query.size > 0;
  const [catalog, feed] = await Promise.all([readCatalogPage(query, PAGE_SIZE), readDiscoverFeed()]);
  const category = query.get("category");

  return (
    <div className="page page-wide discover">
      <header className="page-head">
        <h1>Discover</h1>
      </header>

      <Suspense fallback={<div className="dtool" aria-hidden />}>
        <DiscoverToolbar categories={feed?.categories ?? []} platforms={feed?.platforms ?? []} total={feed?.total ?? catalog?.total ?? 0} />
      </Suspense>

      {!filtered && feed ? (
        <div className="discover-sections">
          <TrendingChart items={feed.trending} />
          <FeaturedRow campaigns={feed.featured} />
          <DiscoverForYou />
          {feed.newest.length > 0 ? (
            <Shelf id="new" title="Recently launched" tip="Went live in the last 14 days." href="/discover?sort=newest#catalog">
              {feed.newest.map((campaign) => (
                <CampaignCard key={campaign.id} campaign={campaign} />
              ))}
            </Shelf>
          ) : null}
          {feed.endingSoon.length > 0 ? (
            <Shelf id="ending" title="Ending soon" tip="Closes within 7 days and still has budget." href="/discover?sort=ending&closingWithinDays=7#catalog">
              {feed.endingSoon.map((campaign) => (
                <CampaignCard key={campaign.id} campaign={campaign} />
              ))}
            </Shelf>
          ) : null}
          {feed.highPaying.length > 0 ? (
            <Shelf id="high" title="High paying" tip="Highest rate per 1,000 verified views, with budget left." href="/discover?sort=rate#catalog">
              {feed.highPaying.map((campaign) => (
                <CampaignCard key={campaign.id} campaign={campaign} />
              ))}
            </Shelf>
          ) : null}
        </div>
      ) : null}

      <section id="catalog" className="catalog2" aria-labelledby="catalog-title">
        <header className="shelf2-head">
          <div className="os-headrow">
            <h2 id="catalog-title" className="os-section-title">
              {filtered ? "Results" : category ?? "All campaigns"}
            </h2>
            {catalog ? (
              <span className="catalog2-count" aria-label={`${catalog.total} campaigns`}>
                {catalog.total.toLocaleString("en-IN")}
              </span>
            ) : null}
            <InfoTip label="Open campaigns you can join or apply to. Demo campaigns are marked." />
          </div>
        </header>

        {catalog === null ? (
          <div className="empty2" role="status">
            <p className="empty2-title">Campaigns could not be loaded</p>
            <p>The catalog service did not respond.</p>
            <a href="/discover" className="cgrid-more">
              Try again
            </a>
          </div>
        ) : catalog.items.length === 0 ? (
          <div className="empty2" role="status">
            <p className="empty2-title">{filtered ? "No campaigns match" : "No open campaigns yet"}</p>
            <p>{filtered ? "Loosen a filter or clear the search." : "New campaigns appear here when brands launch them."}</p>
            {filtered ? (
              <a href="/discover" className="cgrid-more">
                Reset filters
              </a>
            ) : null}
          </div>
        ) : (
          <CatalogGrid initial={catalog} query={query.toString()} pageSize={PAGE_SIZE} />
        )}
      </section>
    </div>
  );
}
