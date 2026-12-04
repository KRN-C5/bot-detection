import Link from "next/link";
import { Check, Eye, Heart, MessageCircle, Percent, Play, Search, TriangleAlert } from "lucide-react";
import { PLATFORM_NAMES, PlatformIcon, PlatformRow } from "@/components/os/platform-icon";
import { InView, ScrollScene } from "@/components/landing/scroll-scene";
import { CoverCard } from "./card";
import { CLIPS, compactViews, seriesPath, type HomeData } from "./data";

/** Pinned choreography needs room: a wide, landscape viewport. Everything else gets the stacked layout. */
const CINEMA = "(min-width: 1000px) and (min-height: 640px)";

/* ------------------------------------------------------------------ */
/* Small pieces of product UI, shared by every scene                   */
/* ------------------------------------------------------------------ */

function Example({ children = "Example" }: { children?: React.ReactNode }) {
  return <span className="zh-example">{children}</span>;
}

function Chart({ series, id, label }: { series: number[]; id: string; label: string }) {
  const { line, area } = seriesPath(series);
  return (
    <svg className="zh-chart" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={label}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.22" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path className="zh-chart-area" d={area} fill={`url(#${id})`} />
      <path className="zh-chart-line" d={line} pathLength={1} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
    </svg>
  );
}

function Metrics({ data }: { data: HomeData }) {
  const { example } = data;
  const items = [
    { icon: Eye, label: "Views", value: compactViews(example.views) },
    { icon: Heart, label: "Likes", value: compactViews(example.likes) },
    { icon: MessageCircle, label: "Comments", value: String(example.comments) },
    { icon: Percent, label: "Engagement", value: example.engagement },
  ];
  return (
    <dl className="zh-metrics">
      {items.map((item) => (
        <div key={item.label}>
          <dt>
            <item.icon size={12} aria-hidden /> {item.label}
          </dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ClipStill({ src, alt = "", className, eager = false }: { src: string; alt?: string; className?: string; eager?: boolean }) {
  return (
    <span className={`zh-clip ${className ?? ""}`}>
      <img src={src} alt={alt} width="360" height="640" loading={eager ? "eager" : "lazy"} decoding="async" />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

export function Hero({ data }: { data: HomeData }) {
  const grid = data.campaigns.slice(0, 6);
  return (
    <ScrollScene className="zh-hero" id="top" mode="pass" aria-labelledby="hero-title">
      <div className="l-wrap zh-hero-top">
        <h1 id="hero-title">
          <span>
            <span>Attention</span>
          </span>
          <span>
            <span>has value.</span>
          </span>
        </h1>
        <div className="zh-hero-side">
          <p>Brands fund campaigns. Creators post. Verified views get paid.</p>
          <div className="zh-actions">
            <Link className="z-btn z-btn-cream" href="/discover">
              Explore campaigns
            </Link>
            <Link className="z-btn z-btn-line" href="/register?role=brand">
              Launch a campaign
            </Link>
          </div>
        </div>
      </div>

      {/* The product itself: Discover with live campaigns, one creator's clip in front. */}
      <div className="l-wrap zh-hero-stage" aria-hidden={grid.length === 0 || undefined}>
        <div className="zh-window">
          <div className="zh-window-bar">
            <span className="zh-window-logo">Zesk</span>
            <span className="zh-window-search">
              <Search size={12} aria-hidden /> Search {data.total > 0 ? `${data.total.toLocaleString("en-IN")} campaigns` : "campaigns"}
            </span>
            <span className="zh-window-tabs" aria-hidden>
              <b>Trending</b>
              <span>New</span>
              <span>Ending soon</span>
            </span>
          </div>
          <ul className="zh-window-grid">
            {grid.map((campaign, index) => (
              <li key={campaign.slug} style={{ "--i": index } as React.CSSProperties}>
                <Link href={`/campaigns/${campaign.slug}`} tabIndex={-1} aria-label={`${campaign.title}, ${campaign.rate} per thousand views`}>
                  <CoverCard campaign={campaign} eager={index < 3} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="zh-hero-clip">
          <span className="zh-clip">
            <picture>
              <source srcSet="/art/clip-creator.avif" type="image/avif" />
              <img src={CLIPS.creator} srcSet={`${CLIPS.creatorSmall} 400w, ${CLIPS.creator} 720w`} sizes="(min-width: 1000px) 17rem, 38vw" alt="A creator filming with a handheld camera" width="720" height="1279" fetchPriority="high" />
            </picture>
          </span>
          <span className="zh-hero-chip">
            <span>
              <Eye size={12} aria-hidden /> {compactViews(data.example.views)} verified views
            </span>
            <b>{data.example.earnedCompact} earned</b>
            <Example />
          </span>
        </div>
      </div>
    </ScrollScene>
  );
}

/* ------------------------------------------------------------------ */
/* Creator story: Discover, Create, Track, Earn                        */
/* ------------------------------------------------------------------ */

const STEPS = ["Discover", "Create", "Track", "Earn"] as const;

export function CreatorStory({ data }: { data: HomeData }) {
  const { example, lead } = data;
  const grid = data.campaigns.slice(0, 8);
  const requirements = data.requirements.length > 0 ? data.requirements : ["Vertical 9:16, 30 to 60 seconds", "Show the product early", "Use the campaign sound"];

  return (
    <ScrollScene className="zs" id="how" mode="pin" steps={4} media={CINEMA} aria-labelledby="zs-title">
      <div className="zs-pin">
        <div className="l-wrap zs-frame">
          <h2 id="zs-title" className="sr-only">
            How creators use Zesk
          </h2>

          <ol className="zs-rail" aria-hidden>
            {STEPS.map((step, index) => (
              <li key={step} data-i={index}>
                {step}
              </li>
            ))}
          </ol>

          <div className="zs-copy">
            <article data-i="0">
              <h3>Your next opportunity is already here.</h3>
              <p>
                {data.total > 0 ? `${data.total.toLocaleString("en-IN")} campaigns` : "Campaigns"}, each with its rate and budget on the card.
              </p>
              <Link className="l-link" href="/discover">
                Browse Discover
              </Link>
            </article>
            <article data-i="1">
              <h3>Create what people want to watch.</h3>
              <p>Join, read the brief, pick up the brand&rsquo;s files and post on your own account.</p>
            </article>
            <article data-i="2">
              <h3>Every view tells a story.</h3>
              <p>Paste the link. Your clip plays inside Zesk beside its verified numbers.</p>
            </article>
            <article data-i="3">
              <h3>Make your creativity count.</h3>
              <p>Approved, verified views are paid at the campaign&rsquo;s rate. Nothing is estimated.</p>
              <Link className="l-link" href="/register">
                Start creating
              </Link>
            </article>
          </div>

          <div className="zs-stage">
            {/* 0. Discover */}
            <div className="zs-layer zs-discover" data-i="0">
              <ul>
                {grid.map((campaign, index) => (
                  <li key={campaign.slug} data-picked={index === 1 || undefined} style={{ "--i": index } as React.CSSProperties}>
                    <CoverCard campaign={campaign} />
                  </li>
                ))}
              </ul>
            </div>

            {/* 1. Create */}
            <div className="zs-layer zs-create" data-i="1">
              <ClipStill src={CLIPS.creatorSmall} className="zs-own" />
              <ClipStill src={CLIPS.side[0]} className="zs-side zs-side-a" />
              <ClipStill src={CLIPS.side[1]} className="zs-side zs-side-b" />
              <div className="zs-brief">
                <p className="zs-brief-title">{lead?.title ?? "Campaign brief"}</p>
                <ul>
                  {requirements.map((item) => (
                    <li key={item}>
                      <Check size={12} aria-hidden strokeWidth={3} /> {item}
                    </li>
                  ))}
                </ul>
                {data.tags.length > 0 ? (
                  <p className="zs-brief-tags">
                    {data.tags.map((tag) => (
                      <code key={tag}>{tag}</code>
                    ))}
                  </p>
                ) : null}
                {lead ? (
                  <p className="zs-brief-rate">
                    <b>{lead.rate}</b> per 1,000 verified views
                  </p>
                ) : null}
              </div>
            </div>

            {/* 2. Track */}
            <div className="zs-layer zs-track" data-i="2">
              <ClipStill src={CLIPS.creatorSmall} className="zs-own" />
              <div className="zs-panel">
                <p className="zs-panel-head">
                  <span>
                    <PlatformIcon platform="INSTAGRAM" size={13} /> {PLATFORM_NAMES["INSTAGRAM"]}
                  </span>
                  <span className="zh-badge" data-tone="ok">
                    <Check size={11} aria-hidden strokeWidth={3} /> Approved
                  </span>
                </p>
                <Metrics data={data} />
                <div className="zs-chartbox">
                  <Chart series={example.series} id="zs-fill-track" label={`Example: verified views rising to ${example.views.toLocaleString("en-IN")} over seven readings`} />
                </div>
                <p className="zs-panel-foot">
                  <span>Verified views</span>
                  <Example />
                </p>
              </div>
            </div>

            {/* 3. Earn */}
            <div className="zs-layer zs-earn" data-i="3">
              <div className="zs-panel">
                <p className="zs-panel-head">
                  <span>Approved earnings</span>
                  <Example />
                </p>
                <p className="zs-earned">{example.earned}</p>
                <p className="zs-earned-sub">
                  {example.views.toLocaleString("en-IN")} verified views at {example.rate} per 1,000
                  {example.cap ? `, capped at ${example.cap} a post` : ""}
                </p>
                <ul className="zs-ledger">
                  {example.ledger.map((row) => (
                    <li key={row.label}>
                      <span>{row.label}</span>
                      <b>{row.amount}</b>
                      <span className="zh-badge" data-tone={row.state === "Available" ? "ok" : undefined}>
                        {row.state}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* The one clip that travels through every step. */}
            <div className="zs-clip">
              <span className="zh-clip">
                <img src={CLIPS.creator} srcSet={`${CLIPS.creatorSmall} 400w, ${CLIPS.creator} 720w`} sizes="(min-width: 1000px) 16rem, 44vw" alt="" width="720" height="1279" loading="lazy" decoding="async" />
                <span className="zs-clip-play" aria-hidden>
                  <Play size={16} fill="currentColor" strokeWidth={0} />
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </ScrollScene>
  );
}

/* ------------------------------------------------------------------ */
/* Brands                                                              */
/* ------------------------------------------------------------------ */

export function BrandLaunch({ data }: { data: HomeData }) {
  const lead = data.lead;
  const platforms = lead?.platforms.length ? lead.platforms : ["INSTAGRAM", "YOUTUBE", "TIKTOK"];
  return (
    <InView as="section" className="zb" id="brands" aria-labelledby="zb-title">
      <div className="l-wrap zb-grid">
        <div className="zb-copy">
          <h2 id="zb-title">
            <span>Launch ideas.</span> <span>Reach audiences.</span>
          </h2>
          <p>Set a rate for every thousand verified views, fund a budget, publish. The budget is the most you can spend.</p>
          <div className="zh-actions">
            <Link className="z-btn z-btn-red" href="/register?role=brand">
              Launch a campaign
            </Link>
            <Link className="l-link" href="/pricing">
              See pricing
            </Link>
          </div>
        </div>

        <div className="zb-stage">
          {/* The campaign form, as it is in the product: identity, platforms, money, rules. */}
          <div className="zb-form">
            <div className="zb-form-cover">{lead ? <img src={lead.cover} alt="" width="320" height="200" loading="lazy" decoding="async" /> : null}</div>
            <p className="zb-form-title">{lead?.title ?? "Your campaign"}</p>
            <p className="zb-form-brand">{lead?.brand ?? "Your brand"}</p>
            <dl>
              <div>
                <dt>Platforms</dt>
                <dd>
                  <PlatformRow platforms={platforms} size={14} />
                </dd>
              </div>
              <div>
                <dt>Rate per 1,000 views</dt>
                <dd>{lead?.rate ?? "You set it"}</dd>
              </div>
              <div>
                <dt>Budget</dt>
                <dd>{lead?.budget ?? "You set it"}</dd>
              </div>
            </dl>
            <span className="zb-form-publish">Publish</span>
          </div>

          {/* One campaign becomes many creators' posts. */}
          <div className="zb-fan" aria-hidden>
            {CLIPS.side.slice(0, 4).map((src, index) => (
              <ClipStill key={src} src={src} className={`zb-fan-${index}`} />
            ))}
          </div>
        </div>
      </div>
    </InView>
  );
}

const CHECKS: Array<[string, "ok" | "look" | "na"]> = [
  ["Post available", "ok"],
  ["Creator ownership", "ok"],
  ["Submission deadline", "ok"],
  ["Required hashtags", "look"],
  ["View growth", "ok"],
  ["Payout eligibility", "ok"],
];

export function BrandIntel({ data }: { data: HomeData }) {
  const lead = data.lead;
  const used = lead?.usedPercent ?? 0;
  return (
    <InView as="section" className="zi" aria-labelledby="zi-title">
      <div className="l-wrap zi-head">
        <h2 id="zi-title">Clarity behind every campaign.</h2>
        <p>Watch each post, see its verified numbers, and read the checks before you approve it.</p>
      </div>

      <div className="l-wrap">
        <div className="zi-workspace">
          <div className="zi-video">
            <span className="zh-clip">
              <img src={CLIPS.side[0]} alt="" width="360" height="640" loading="lazy" decoding="async" />
              <span className="zs-clip-play" aria-hidden>
                <Play size={16} fill="currentColor" strokeWidth={0} />
              </span>
            </span>
          </div>

          <div className="zi-main">
            <p className="zi-title">{lead?.title ?? "Campaign"}</p>
            <p className="zi-sub">
              <span className="zh-badge" data-tone="wait">
                Pending review
              </span>
              <Example />
            </p>
            <Metrics data={data} />
            <div className="zs-chartbox">
              <Chart series={data.example.series} id="zi-fill" label="Example: verified views over seven readings" />
            </div>
            {lead ? (
              <div className="zi-budget">
                <p>
                  <span>Budget used</span>
                  <b>
                    {lead.remaining} left of {lead.budget}
                  </b>
                </p>
                <span className="zi-bar" role="img" aria-label={`${used}% of the budget is allocated`}>
                  <i style={{ "--w": `${Math.max(2, used)}%` } as React.CSSProperties} />
                </span>
              </div>
            ) : null}
          </div>

          <div className="zi-side">
            <p className="zi-side-head">
              <span>Verification</span>
              <span className="zh-badge" data-tone="ok">
                Low risk
              </span>
            </p>
            <ul className="zi-checks">
              {CHECKS.map(([label, state], index) => (
                <li key={label} data-state={state} style={{ "--i": index } as React.CSSProperties}>
                  <i aria-hidden>{state === "look" ? <TriangleAlert size={10} strokeWidth={3} /> : <Check size={10} strokeWidth={3} />}</i>
                  <span>{label}</span>
                  <small>{state === "look" ? "Check" : "Passed"}</small>
                </li>
              ))}
            </ul>
            <p className="zi-decide" aria-hidden>
              <span>Reject</span>
              <b>Approve</b>
            </p>
          </div>
        </div>
        <p className="zi-note">Risk signals are prompts for a reviewer, drawn from recorded data. A person makes every decision.</p>
      </div>
    </InView>
  );
}

/* ------------------------------------------------------------------ */
/* Ecosystem                                                           */
/* ------------------------------------------------------------------ */

const CHAIN: Array<[string, string]> = [
  ["Brands", "fund a budget and set a rate"],
  ["Campaigns", "carry the brief and the terms"],
  ["Creators", "join and post on their own accounts"],
  ["Content", "plays inside Zesk, from the platform"],
  ["Performance", "is verified, view by view"],
  ["Earnings", "are paid from the budget, never beyond it"],
];

export function Ecosystem() {
  return (
    <ScrollScene className="ze" mode="pass" steps={CHAIN.length + 1} aria-labelledby="ze-title">
      <div className="l-wrap ze-grid">
        <div className="ze-head">
          <h2 id="ze-title">One line from budget to payout.</h2>
          <p className="ze-platforms">
            <PlatformIcon platform="YOUTUBE" size={20} />
            <PlatformIcon platform="INSTAGRAM" size={20} />
            <PlatformIcon platform="TIKTOK" size={20} />
            <span className="sr-only">YouTube, Instagram and TikTok</span>
          </p>
        </div>
        <ol className="ze-chain">
          {CHAIN.map(([word, line], index) => (
            <li key={word} data-i={index}>
              <b>{word}</b>
              <span>{line}</span>
            </li>
          ))}
        </ol>
      </div>
    </ScrollScene>
  );
}

/* ------------------------------------------------------------------ */
/* Closing                                                             */
/* ------------------------------------------------------------------ */

export function Closing() {
  return (
    <ScrollScene as="section" className="zc" mode="pass" aria-labelledby="zc-title">
      <div className="l-wrap zc-top">
        <h2 id="zc-title">The future of content is yours to create.</h2>
        <div className="zc-paths">
          <Link href="/register" className="zc-path">
            <span>For creators</span>
            <b>Start creating</b>
          </Link>
          <Link href="/register?role=brand" className="zc-path">
            <span>For brands</span>
            <b>Launch a campaign</b>
          </Link>
        </div>
      </div>
      <div className="zc-photo">
        <img
          src="/art/zesk-street.webp"
          srcSet="/art/zesk-street-820.webp 820w, /art/zesk-street.webp 1600w"
          sizes="100vw"
          alt="A red Zesk billboard on a building above a busy Mumbai street"
          width="1600"
          height="900"
          loading="lazy"
          decoding="async"
        />
      </div>
    </ScrollScene>
  );
}
