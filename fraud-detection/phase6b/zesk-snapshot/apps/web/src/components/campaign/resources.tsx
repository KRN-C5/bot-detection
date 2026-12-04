"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, BookOpen, Clapperboard, FileText, FolderOpen, Link2, Lock, Package, Palette, Shapes, StickyNote, type LucideIcon } from "lucide-react";
import { InfoTip, Tip } from "@/components/os/tooltip";
import { api } from "@/lib/api";
import type { CampaignResource } from "@/lib/campaign-insights";

export const RESOURCE_META: Record<string, { label: string; icon: LucideIcon }> = {
  DRIVE: { label: "Google Drive", icon: FolderOpen },
  NOTION: { label: "Notion", icon: StickyNote },
  DROPBOX: { label: "Dropbox", icon: Package },
  BRAND_ASSETS: { label: "Brand assets", icon: Palette },
  VIDEO: { label: "Reference video", icon: Clapperboard },
  GUIDELINES: { label: "Guidelines", icon: BookOpen },
  BRIEF: { label: "Creative brief", icon: FileText },
  LOGO: { label: "Logos", icon: Shapes },
  LINK: { label: "Link", icon: Link2 },
};

/**
 * Reference materials from the brand. Public resources open for everyone; member-only
 * ones are listed with a lock until the viewer joins, so nobody is surprised by what
 * joining unlocks. Links always open in a new tab with no referrer.
 */
export function CampaignResources({ slug }: { slug: string }) {
  const query = useQuery({
    queryKey: ["campaign-resources", slug],
    queryFn: () => api<{ canManage: boolean; items: CampaignResource[] }>(`/campaigns/${slug}/resources`),
    staleTime: 30_000,
  });
  const items = query.data?.items ?? [];
  if (query.isLoading) {
    return (
      <section className="cdet-section" aria-busy="true">
        <div className="skeleton h-5 w-40 rounded" />
        <div className="res-grid mt-3">
          <div className="skeleton h-14 rounded-xl" />
          <div className="skeleton h-14 rounded-xl" />
          <div className="skeleton h-14 rounded-xl" />
        </div>
      </section>
    );
  }
  if (items.length === 0) return null;
  const locked = items.filter((item) => item.locked).length;

  return (
    <section className="cdet-section" aria-labelledby="resources-title">
      <div className="os-headrow">
        <h2 id="resources-title" className="os-section-title">
          Reference materials
        </h2>
        <InfoTip label={locked > 0 ? `${locked} open after you join.` : "Links from the brand. They open in a new tab."} />
      </div>
      <ul className="res-grid">
        {items.map((item) => {
          const meta = RESOURCE_META[item.kind] ?? RESOURCE_META.LINK!;
          const body = (
            <>
              <span className="res-icon" aria-hidden>
                <meta.icon size={16} strokeWidth={1.75} />
              </span>
              <span className="res-text">
                <span className="res-title">{item.title}</span>
                <span className="res-kind">
                  {meta.label}
                  {item.host ? ` · ${item.host}` : ""}
                </span>
              </span>
              <span className="res-open" aria-hidden>
                {item.locked ? <Lock size={13} /> : <ArrowUpRight size={14} />}
              </span>
            </>
          );
          return (
            <li key={item.id}>
              {item.locked || !item.url ? (
                <Tip label="Opens after you join">
                  <span className="res res-locked" tabIndex={0} aria-label={`${item.title}, ${meta.label}. Opens after you join.`}>
                    {body}
                  </span>
                </Tip>
              ) : item.description ? (
                <Tip label={item.description}>
                  <a className="res" href={item.url} target="_blank" rel="noopener noreferrer nofollow">
                    {body}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </Tip>
              ) : (
                <a className="res" href={item.url} target="_blank" rel="noopener noreferrer nofollow">
                  {body}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
