import type { Meta, StoryObj } from "@storybook/react";
import type { PublicCampaign } from "@clipx/contracts";
import { CampaignCard } from "@/components/campaign-card";

const baseCampaign: PublicCampaign = {
  id: "cmp_story_0001",
  slug: "monsoon-reset",
  title: "The Monsoon Reset",
  description:
    "Cut a 30-second story about starting fresh when the rain arrives. Show the product once, keep the rest personal.",
  contentType: "CLIPPING",
  rewardModel: "CPM",
  visibility: "PUBLIC",
  status: "ACTIVE",
  currency: "INR",
  rewardBudgetMinor: "20000000",
  allocatedMinor: "800000",
  reservedMinor: "0",
  startsAt: "2026-11-01T00:00:00.000Z",
  endsAt: "2026-12-15T00:00:00.000Z",
  brand: { id: "brd_story_0001", name: "Aurea Skin", logoUrl: null },
  platforms: ["YOUTUBE", "INSTAGRAM"],
  rateLabel: "₹75 per 1,000 views",
  rules: {
    ratePerThousandMinor: "7500",
    perSubmissionCapMinor: "500000",
    minimumEligibleViews: 1000,
    trackingPeriodDays: 14,
    requiredHashtags: ["#AureaMonsoon"],
    requiredMentions: ["@aureaskin"],
  },
  ruleVersionId: "crv_story_0001",
  creatorCount: 24,
  capacityPercent: 4,
  isDemo: true,
  version: 3,
};

const meta: Meta<typeof CampaignCard> = {
  title: "Marketplace/Campaign card",
  component: CampaignCard,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <div className="w-[24rem] bg-paper-2 p-6">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Cpm: Story = {
  args: { campaign: baseCampaign },
};

export const AlmostFull: Story = {
  args: {
    campaign: {
      ...baseCampaign,
      id: "cmp_story_0002",
      slug: "streetwear-drop",
      title: "Streetwear Drop 004",
      description: "One fit check, one drop. Show the jacket in daylight and tell us where you would wear it.",
      contentType: "UGC",
      rewardModel: "FIXED_POST",
      rewardBudgetMinor: "30000000",
      allocatedMinor: "27600000",
      brand: { id: "brd_story_0002", name: "Northline", logoUrl: null },
      platforms: ["INSTAGRAM"],
      rateLabel: "₹2,500 per post",
      rules: null,
      ruleVersionId: null,
      creatorCount: 61,
      capacityPercent: 92,
      version: 5,
    },
  },
};

export const Grid: Story = {
  args: { campaign: baseCampaign },
  render: () => (
    <div className="grid w-[52rem] gap-4 sm:grid-cols-2">
      <CampaignCard campaign={baseCampaign} />
      <CampaignCard
        campaign={{
          ...baseCampaign,
          id: "cmp_story_0003",
          slug: "cold-brew",
          title: "Cold Brew, Hot Takes",
          rewardModel: "RETAINER",
          contentType: "SPONSORED_ORIGINAL",
          rewardBudgetMinor: "7500000",
          rateLabel: "₹15,000 retainer",
          platforms: ["YOUTUBE"],
          creatorCount: 1,
          capacityPercent: 12,
        }}
      />
    </div>
  ),
};
