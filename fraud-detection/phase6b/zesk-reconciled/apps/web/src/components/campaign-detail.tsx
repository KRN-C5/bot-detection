import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { PublicCampaign } from "@clipx/contracts";
import { CampaignActions } from "./campaign-actions";
import { CampaignCard, rateFigure } from "./campaign-card";
import { CampaignInsights } from "./campaign/insights";
import { CampaignResources } from "./campaign/resources";
import { LivingCover } from "./discover/living-cover";
import { PLATFORM_NAMES, PlatformIcon } from "./os/platform-icon";
import { InfoTip } from "./os/tooltip";
import { StatusBadge } from "./primitives";
import { SampleClips } from "./sample-clips";
import { SaveBrief } from "./save-brief";
import type { SampleClip } from "@/lib/api";
import { campaignGround } from "@/lib/campaign-art";
import type { CampaignInsights as Insights } from "@/lib/campaign-insights";
import { daysLeft, formatShortDate, humanize, initials, rupeesCompact } from "@/lib/utils";

const CONTENT_LABELS: Record<string, string> = { UGC: "Organic UGC", CLIPPING: "Clipping", SPONSORED_ORIGINAL: "Sponsored original", SOUND_PROMOTION: "Sound promotion", LOGO_PLACEMENT: "Logo placement", SLIDESHOW: "Slideshow" };

/**
 * The campaign page, laid out like a product page: identity and the one action first,
 * the terms as a strip of facts, then budget, earnings, materials, people and analytics
 * in that order. Payout figures are the campaign's actual terms and recorded earnings;
 * nothing here predicts what a creator might earn.
 */
export function CampaignDetail({
  initialCampaign,
  related,
  sampleClips = [],
  insights,
}: {
  initialCampaign: PublicCampaign;
  related: PublicCampaign[];
  sampleClips?: SampleClip[];
  insights: Insights | null;
}) {
  const campaign = initialCampaign;
  const rules = campaign.rules;
  const rate = rateFigure(campaign);
  const payout = insights?.payout ?? null;
  const tags = [...(rules?.requiredHashtags ?? []), ...(rules?.requiredMentions ?? [])];

  return (
    <div className="page cdet" style={{ ["--cover-ground" as string]: campaignGround(campaign.slug) }}>
      <Link href="/discover" className="cdet-back">
        <ChevronLeft aria-hidden size={15} />
        Discover
      </Link>

      <header className="cdet-head">
        <LivingCover slug={campaign.slug} category={campaign.category} coverImageUrl={campaign.coverImageUrl} className="cdet-cover" priority />
        <div className="cdet-id">
          <p className="cdet-brand">
            <span className="cdet-brand-mark" aria-hidden>
              {initials(campaign.brand.name).slice(0, 1)}
            </span>
            {campaign.brand.name}
            {campaign.category ? <span className="cdet-cat">{campaign.category}</span> : null}
          </p>
          <h1 className="cdet-title">{campaign.title}</h1>
          <p className="cdet-desc">{campaign.description}</p>
          <div className="cdet-chips">
            <StatusBadge status={campaign.status} />
            <span className="chip2">{CONTENT_LABELS[campaign.contentType] ?? humanize(campaign.contentType)}</span>
            {campaign.visibility === "APPLICATION" ? <span className="chip2">Apply to join</span> : null}
            {campaign.isDemo ? (
              <span className="chip2 chip2-demo">
                Demo
                <InfoTip label="A fictional campaign for demonstration. No real brand, and no real money moves." size={12} />
              </span>
            ) : null}
          </div>
          <ul className="cdet-platforms" aria-label="Accepted platforms">
            {campaign.platforms.map((platform) => (
              <li key={platform}>
                <PlatformIcon platform={platform} size={14} tone />
                {PLATFORM_NAMES[platform] ?? humanize(platform)}
              </li>
            ))}
          </ul>
        </div>

        <aside id="join-panel" className="cdet-action os-panel" aria-label="Join this campaign">
          <p className="cdet-action-rate tabular-nums">
            {rate ? (
              <>
                <b>{rate}</b>
                <span>per 1,000 verified views</span>
              </>
            ) : (
              <span>{campaign.rateLabel}</span>
            )}
          </p>
          <CampaignActions campaign={campaign} />
          <div className="cdet-action-foot">
            <SaveBrief slug={campaign.slug} title={campaign.title} />
            {campaign.isDemo ? <span>Sandbox · no real money</span> : null}
          </div>
        </aside>
      </header>

      {/* The terms. Always visible: payment terms never sit behind a hover. */}
      <dl className="facts">
        <Fact label="Rate" value={rate ?? "—"} unit="/ 1K views" tip="Paid per 1,000 verified views, before the 5% creator service fee." />
        <Fact
          label="Min payout"
          value={payout ? rupeesCompact(payout.minimumPayoutMinor) : "—"}
          unit="per post"
          tip={payout ? `A post qualifies at ${payout.minimumEligibleViews.toLocaleString("en-IN")} verified views. That is the smallest amount a qualifying post earns.` : undefined}
        />
        <Fact
          label="Max payout"
          value={payout?.maximumPayoutMinor ? rupeesCompact(payout.maximumPayoutMinor) : "No cap"}
          unit={payout?.maximumPayoutMinor ? "per post" : undefined}
          tip="The most one post can earn, however many views it gets. The limit applies to each post, not to you or the campaign."
        />
        <Fact label="Budget" value={rupeesCompact(campaign.rewardBudgetMinor)} unit={`${rupeesCompact(insights?.budget.remainingMinor ?? campaign.remainingMinor ?? "0")} left`} />
        <Fact label="Closes" value={formatShortDate(campaign.endsAt)} unit={daysLeft(campaign.endsAt)} />
        <Fact label="Creators" value={campaign.creatorCount.toLocaleString("en-IN")} unit="joined" />
      </dl>

      <CampaignInsightsBudget slug={campaign.slug} insights={insights} platforms={campaign.platforms}>
        <section className="cdet-section" aria-labelledby="req-title">
          <div className="os-headrow">
<h2 id="req-title" className="os-section-title">Requirements</h2>
<InfoTip label={`Rules are frozen when you join (version ${campaign.ruleVersionId ?? "—"}). They cannot change for you afterwards.`} />
</div>
          <div className="os-panel reqs">
            {campaign.contentRequirements?.length ? (
              <ul className="reqs-list">
                {campaign.contentRequirements.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : null}
            <dl className="reqs-facts">
              {tags.length > 0 ? (
                <div>
                  <dt>Include</dt>
                  <dd className="reqs-tags">
                    {tags.map((tag) => (
                      <code key={tag}>{tag}</code>
                    ))}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>Qualifies at</dt>
                <dd>{rules ? `${rules.minimumEligibleViews.toLocaleString("en-IN")} verified views` : "Set on application"}</dd>
              </div>
              <div>
                <dt>Tracking</dt>
                <dd>{rules?.trackingPeriodDays ?? 30} days per post</dd>
              </div>
              <div>
                <dt>Submit</dt>
                <dd>{campaign.requiresDraftReview ? "Draft for approval, then the live link" : "The live post link"}</dd>
              </div>
            </dl>
          </div>
        </section>

        <CampaignResources slug={campaign.slug} />
      </CampaignInsightsBudget>

      {sampleClips.length > 0 ? (
        <section className="cdet-section" aria-labelledby="examples-title">
          <div className="os-headrow">
<h2 id="examples-title" className="os-section-title">Approved examples</h2>
<InfoTip label="Clips the brand approved and chose to share. Views are verified." />
</div>
          <SampleClips clips={sampleClips} campaignTitle={campaign.title} />
        </section>
      ) : null}

      {related.length > 0 ? (
        <section className="cdet-section" aria-labelledby="related-title">
          <h2 id="related-title" className="os-section-title">
            More like this
          </h2>
          <div className="cgrid">
            {related.map((item) => (
              <CampaignCard key={item.id} campaign={item} />
            ))}
          </div>
        </section>
      ) : null}

      <a href="#join-panel" className="cdet-mobile-cta">
        {rate ? <b className="tabular-nums">{rate} / 1K</b> : null}
        <span>{campaign.visibility === "APPLICATION" ? "Apply to join" : "Join campaign"}</span>
      </a>
    </div>
  );
}

/** Budget and platform panels first, then whatever the page slots between them and the leaderboard. */
function CampaignInsightsBudget({ slug, insights, platforms, children }: { slug: string; insights: Insights | null; platforms: string[]; children: React.ReactNode }) {
  return <CampaignInsights slug={slug} initial={insights} platforms={platforms} between={children} />;
}

function Fact({ label, value, unit, tip }: { label: string; value: string; unit?: string | undefined; tip?: string | undefined }) {
  return (
    <div className="fact">
      <dt>
        {label}
        {tip ? <InfoTip label={tip} size={12} /> : null}
      </dt>
      <dd className="tabular-nums">{value}</dd>
      {unit ? <dd className="fact-unit">{unit}</dd> : null}
    </div>
  );
}
