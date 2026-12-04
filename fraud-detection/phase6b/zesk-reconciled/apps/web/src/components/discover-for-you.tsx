"use client";

import { useQuery } from "@tanstack/react-query";
import { CampaignCard } from "./campaign-card";
import { Shelf } from "./discover/shelf";
import { useAuth } from "./providers";
import { api, type Recommendations } from "@/lib/api";
import { humanize } from "@/lib/utils";

/**
 * Recommended campaigns, matched on the server to the creator's specialties and
 * connected platforms. Hidden for visitors, brands and the Zesk team.
 */
export function DiscoverForYou() {
  const { user, loading } = useAuth();
  const isCreator = Boolean(user && !user.isAdmin && user.activeWorkspace?.type !== "BRAND");
  const query = useQuery({
    queryKey: ["campaigns", "recommended", 12],
    queryFn: () => api<Recommendations>("/campaigns/recommended?limit=12"),
    enabled: isCreator,
    staleTime: 60_000,
  });

  if (loading || !isCreator || !query.data || query.data.items.length < 3) return null;
  const { basis, inputs, items } = query.data;
  const tip =
    basis === "profile"
      ? `Matched to ${[...inputs.specialties, ...inputs.platforms.map(humanize)].join(", ")}.`
      : "Newest open campaigns. Add specialties to your profile for closer matches.";

  return (
    <Shelf id="for-you" title="Recommended" tip={tip}>
      {items.map((campaign) => (
        <CampaignCard key={campaign.id} campaign={campaign} />
      ))}
    </Shelf>
  );
}
