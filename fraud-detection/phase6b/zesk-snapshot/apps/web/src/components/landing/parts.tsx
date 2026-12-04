import Link from "next/link";
import { Check, Clock, Link2 } from "lucide-react";
import type { PublicCampaign } from "@clipx/contracts";
import { applyBps } from "@clipx/utilities/money";
import { campaignArt } from "@/lib/campaign-art";
import { humanize, rupees, rupeesCompact } from "@/lib/utils";

/** Platform fee charged to the business on top of the reward budget (see routes/campaigns.ts). */
export const PLATFORM_FEE_BPS = 1_000;

/* ------------------------------------------------------------------ hero */

/** Hero for the public pages that do not carry the billboard scene. */
export function PageHero({
  title,
  lead,
  children,
}: {
  title: string;
  lead: string;
  children: React.ReactNode;
}) {
  return (
    <section className="page-hero" id="top" aria-labelledby="page-hero-title">
      <div className="l-wrap">
        <h1 id="page-hero-title">{title}</h1>
        <div className="page-hero-side">
          <p>{lead}</p>
          <div className="hero-actions">{children}</div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- questions */

export function Questions({
  title,
  items,
}: {
  title: string;
  items: Array<{ q: string; a: React.ReactNode }>;
}) {
  return (
    <section className="faq" id="questions" aria-labelledby="faq-title">
      <div className="l-wrap faq-grid">
        <h2 id="faq-title">{title}</h2>
        <div className="faq-list">
          {items.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <div>{item.a}</div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- close */

export function Closing({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="closing" aria-labelledby="closing-title">
      <div className="l-wrap closing-grid">
        <h2 id="closing-title">{title}</h2>
        <div className="hero-actions">{children}</div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- footer */

export function LandingFooter() {
  return (
    <footer className="zf">
      <div className="l-wrap zf-top">
        <div>
          <p className="zf-word">Zesk</p>
          <p className="zf-tag">Short-form video campaigns, paid per verified view.</p>
        </div>
        <div className="zf-links">
          <nav aria-label="Product">
            <h2>Product</h2>
            <Link href="/discover">Discover</Link>
            <Link href="/pricing">Pricing</Link>
            <Link href="/pricing#questions">Questions</Link>
          </nav>
          <nav aria-label="Creators">
            <h2>Creators</h2>
            <Link href="/creators">How it works</Link>
            <Link href="/register">Start creating</Link>
            <Link href="/app/wallet">Wallet</Link>
          </nav>
          <nav aria-label="Brands">
            <h2>Brands</h2>
            <Link href="/register?role=brand">Launch a campaign</Link>
            <Link href="/agencies">For agencies</Link>
            <Link href="/brand">Brand workspace</Link>
          </nav>
          <nav aria-label="Contact">
            <h2>Contact</h2>
            <Link href="/book?for=brand">Book a call</Link>
            <Link href="/book?for=agency">Agency demo</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </div>
      <div className="l-wrap zf-base">
        <p>© {new Date().getFullYear()} Zesk. Built for India, amounts in INR.</p>
        <p>
          <span>
            <i aria-hidden="true" />
            Sandbox pilot. No real money moves; demo data is labelled.
          </span>
        </p>
      </div>
    </footer>
  );
}

/* ---------------------------------------------------------------- panels */
/* Small pieces of the real product drawn with data from an open campaign.  */
/* With no campaign available they show structure only, never invented      */
/* numbers.                                                                 */

type Maybe = PublicCampaign | null;

export function CampaignPanel({ campaign }: { campaign: Maybe }) {
  return (
    <div className="panel panel-discover">
      <span className="panel-ghost" />
      <span className="panel-ghost" />
      <div className="panel-card">
        <span className="panel-art">
          {campaign ? <img src={campaignArt(campaign.slug)} alt="" width="627" height="418" loading="lazy" /> : null}
        </span>
        <span className="panel-meta">
          {campaign ? campaign.brand.name : "Brand name"}
          {campaign?.isDemo ? " (demo campaign)" : ""}
        </span>
        <strong>{campaign ? campaign.title : "Campaign title"}</strong>
        <span className="panel-row">
          <b>{campaign ? campaign.rateLabel : "Rate per 1K views"}</b>
          <span>{campaign ? `${rupeesCompact(campaign.rewardBudgetMinor)} budget` : "Budget"}</span>
        </span>
      </div>
    </div>
  );
}

export function BriefPanel({ campaign }: { campaign: Maybe }) {
  const tags = campaign?.rules
    ? [...campaign.rules.requiredHashtags, ...campaign.rules.requiredMentions]
    : ["Required tags"];
  const platforms = campaign ? campaign.platforms.map(humanize) : ["Accepted platforms"];
  return (
    <div className="panel panel-create">
      <div className="panel-phone">
        {campaign ? <img src={campaignArt(campaign.slug)} alt="" width="627" height="418" loading="lazy" /> : null}
        <span>Creator&apos;s clip</span>
      </div>
      <div className="panel-brief">
        <p>Tags to include</p>
        <ul>
          {tags.map((tag) => (
            <li key={tag}>{tag}</li>
          ))}
        </ul>
        <p>Publish on</p>
        <ul>
          {platforms.map((platform) => (
            <li key={platform}>{platform}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function FundingPanel({ campaign }: { campaign: Maybe }) {
  const budget = campaign ? BigInt(campaign.rewardBudgetMinor) : null;
  const fee = budget === null ? null : applyBps(budget, PLATFORM_FEE_BPS);
  return (
    <div className="panel panel-reward">
      <p className="panel-label">{campaign ? `Funding: ${campaign.title}` : "What a brand pays at launch"}</p>
      <p className="panel-total">{budget !== null && fee !== null ? rupees(budget + fee) : "Payable total"}</p>
      <dl>
        <div>
          <dt>Creator reward budget</dt>
          <dd>{budget !== null ? rupees(budget) : ""}</dd>
        </div>
        <div>
          <dt>Platform fee, 10%</dt>
          <dd>{fee !== null ? rupees(fee) : ""}</dd>
        </div>
        <div>
          <dt>Payable total</dt>
          <dd>{budget !== null && fee !== null ? rupees(budget + fee) : ""}</dd>
        </div>
      </dl>
    </div>
  );
}

export function ReviewPanel() {
  return (
    <div className="panel panel-submit">
      <p className="panel-field">
        <Link2 size={18} />
        <span>Link to the published post</span>
      </p>
      <ol>
        <li data-state="done">
          <Check size={16} />
          <span>Link and platform checked</span>
          <em>Done</em>
        </li>
        <li data-state="done">
          <Check size={16} />
          <span>Views verified</span>
          <em>Done</em>
        </li>
        <li data-state="now">
          <Clock size={16} />
          <span>Your review</span>
          <em>Pending</em>
        </li>
      </ol>
    </div>
  );
}

export function SubmitPanel() {
  return (
    <div className="panel panel-submit">
      <p className="panel-field">
        <Link2 size={18} />
        <span>Link to your published post</span>
      </p>
      <ol>
        <li data-state="done">
          <Check size={16} />
          <span>Link received</span>
          <em>Done</em>
        </li>
        <li data-state="done">
          <Check size={16} />
          <span>Views verified</span>
          <em>Done</em>
        </li>
        <li data-state="now">
          <Clock size={16} />
          <span>Brand review</span>
          <em>Pending</em>
        </li>
      </ol>
    </div>
  );
}

export function SpendPanel({ campaign }: { campaign: Maybe }) {
  const budget = campaign ? BigInt(campaign.rewardBudgetMinor) : null;
  const allocated = campaign ? BigInt(campaign.allocatedMinor) : null;
  const reserved = campaign ? BigInt(campaign.reservedMinor) : null;
  const remaining = budget !== null && allocated !== null && reserved !== null ? budget - allocated - reserved : null;
  return (
    <div className="panel panel-reward">
      <p className="panel-label">{campaign ? `Spend: ${campaign.title}` : "How spend is reported"}</p>
      <p className="panel-total">{campaign ? `${campaign.capacityPercent.toFixed(0)}% used` : "Budget used"}</p>
      <div className="panel-bar" aria-hidden="true">
        <span style={{ transform: `scaleX(${Math.min(1, (campaign?.capacityPercent ?? 0) / 100)})` }} />
      </div>
      <dl>
        <div>
          <dt>Allocated to creators</dt>
          <dd>{allocated !== null ? rupees(allocated) : ""}</dd>
        </div>
        <div>
          <dt>Reserved</dt>
          <dd>{reserved !== null ? rupees(reserved) : ""}</dd>
        </div>
        <div>
          <dt>Remaining</dt>
          <dd>{remaining !== null ? rupees(remaining > 0n ? remaining : 0n) : ""}</dd>
        </div>
      </dl>
    </div>
  );
}

/** The terms a creator is paid on, read from a live campaign. No projected earnings. */
export function RewardPanel({ campaign }: { campaign: Maybe }) {
  const rules = campaign?.rules ?? null;
  return (
    <div className="panel panel-reward">
      <p className="panel-label">{campaign ? campaign.title : "How a campaign pays"}</p>
      <p className="panel-total">{campaign ? campaign.rateLabel : "A set rate per 1,000 views"}</p>
      <dl>
        <div>
          <dt>Counts from</dt>
          <dd>{rules ? `${rules.minimumEligibleViews.toLocaleString("en-IN")} verified views` : "Verified views"}</dd>
        </div>
        <div>
          <dt>Most one post can earn</dt>
          <dd>{rules?.perSubmissionCapMinor ? rupees(rules.perSubmissionCapMinor) : "Set per campaign"}</dd>
        </div>
        <div>
          <dt>Creator service fee</dt>
          <dd>5% at settlement</dd>
        </div>
      </dl>
    </div>
  );
}

/* ----------------------------------------------------------------- story */

export interface StoryStep {
  title: string;
  copy: string;
  panel: React.ReactNode;
}

/** The step list used inside a pinned <ScrollScene className="story">. */
export function StorySteps({ steps }: { steps: StoryStep[] }) {
  return (
    <ol className="story-steps">
      {steps.map((step) => (
        <li key={step.title}>
          <div className="story-text">
            <h3>{step.title}</h3>
            <p>{step.copy}</p>
          </div>
          <div className="story-panel" aria-hidden="true">
            {step.panel}
          </div>
        </li>
      ))}
    </ol>
  );
}
