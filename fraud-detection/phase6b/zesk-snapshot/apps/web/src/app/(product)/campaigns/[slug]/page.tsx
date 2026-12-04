import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CampaignDetail } from "@/components/campaign-detail";
import { getCampaignInsights, getCampaignPage, getPublicCampaign, listPublicCampaigns } from "@/lib/server-api";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const campaign = await getPublicCampaign(slug);
  if (!campaign) return { title: "Campaign not found" };
  return {
    title: campaign.title,
    description: campaign.description.slice(0, 155),
  };
}

export default async function CampaignPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = await getCampaignPage(slug);
  if (!page) notFound();
  const { campaign, sampleClips } = page;
  const [insights, sameCategory] = await Promise.all([
    getCampaignInsights(slug),
    campaign.category ? listPublicCampaigns({ category: campaign.category, limit: 7 }) : listPublicCampaigns({ platform: campaign.platforms[0], limit: 7 }),
  ]);
  return (
    <CampaignDetail
      initialCampaign={campaign}
      sampleClips={sampleClips}
      insights={insights}
      related={sameCategory.filter((item) => item.id !== campaign.id).slice(0, 5)}
    />
  );
}
