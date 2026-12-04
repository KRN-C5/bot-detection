import type { Metadata } from "next";
import Link from "next/link";
import { LandingNav } from "@/components/landing/landing-nav";
import {
  BriefPanel,
  CampaignPanel,
  Closing,
  LandingFooter,
  PageHero,
  Questions,
  RewardPanel,
  StorySteps,
  SubmitPanel,
} from "@/components/landing/parts";
import { readPublicCampaigns } from "@/lib/server-api";
import "../styles/landing.css";

export const metadata: Metadata = {
  title: "For creators and clippers",
  description: "Pick a campaign, post a clip or original video, submit the link and track your earnings on Zesk.",
};
export const dynamic = "force-dynamic";

export default async function CreatorsPage() {
  const campaigns = (await readPublicCampaigns({ limit: 1 })) ?? [];
  const lead = campaigns[0] ?? null;

  return (
    <div className="zesk-landing">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <LandingNav current="creators" />
      <main id="main">
        <PageHero
          title="Post what you make. Get paid for the views."
          lead="Anyone with a channel can join. Choose a campaign, publish a clip or an original video, and earn a set rate for every thousand verified views."
        >
          <Link className="z-btn z-btn-cream" href="/register">
            Create a creator account
          </Link>
          <Link className="z-btn z-btn-line" href="/discover">
            Browse campaigns
          </Link>
        </PageHero>

        <section className="story story-flow" id="how-it-works" aria-labelledby="story-title">
          <div className="story-wrap">
            <h2 id="story-title">Discover, post, earn.</h2>
            <StorySteps
              steps={[
                {
                  title: "Discover a campaign",
                  copy: "Browse open campaigns by specialty, platform and payout. Each one shows its rate, budget and closing date before you sign in.",
                  panel: <CampaignPanel campaign={lead} />,
                },
                {
                  title: "Read the brief and post",
                  copy: "Clipping campaigns give you footage to cut. Organic UGC campaigns ask for your own video. Post it on a platform the brief allows, with the tags it asks for.",
                  panel: <BriefPanel campaign={lead} />,
                },
                {
                  title: "Submit the link",
                  copy: "Paste the link to your published post. You can follow it from received, to views verified, to the brand's decision.",
                  panel: <SubmitPanel />,
                },
                {
                  title: "Earn and withdraw",
                  copy: "Approved, verified views are settled at the campaign rate. Your wallet shows the gross amount, the fee and what you can withdraw.",
                  panel: <RewardPanel campaign={lead} />,
                },
              ]}
            />
          </div>
        </section>

        <section className="checks" aria-labelledby="creator-facts-title">
          <div className="l-wrap">
            <h2 id="creator-facts-title">What to expect.</h2>
            <div className="checks-grid">
              <article>
                <h3>You choose the work</h3>
                <ul>
                  <li>Join any open campaign that fits your channel. There is no minimum number.</li>
                  <li>The rate and rules you join under are frozen for you, even if the brand edits later.</li>
                  <li>One post can be submitted to one campaign.</li>
                </ul>
              </article>
              <article>
                <h3>How earnings add up</h3>
                <dl className="earn">
                  <div>
                    <dt>Gross reward</dt>
                    <dd>Verified views ÷ 1,000 × campaign rate</dd>
                  </div>
                  <div>
                    <dt>Creator service fee</dt>
                    <dd>5% of the gross reward, deducted at settlement</dd>
                  </div>
                  <div className="earn-net">
                    <dt>Net to wallet</dt>
                    <dd>Gross reward minus the service fee</dd>
                  </div>
                </dl>
                <p className="earn-note">Each campaign sets a minimum view count and may cap the reward per post.</p>
              </article>
              <article>
                <h3>When money arrives</h3>
                <ul>
                  <li>Views are verified, the brand approves, then the campaign settles and the payout round is released.</li>
                  <li>After release the amount is available to withdraw to a verified payout account.</li>
                  <li>Zesk is in a sandbox pilot: balances and withdrawals use demo money for now.</li>
                </ul>
              </article>
            </div>
          </div>
        </section>

        <Questions
          title="Creator questions"
          items={[
            {
              q: "Who can join?",
              a: <p>Anyone who can publish on a platform a campaign allows. There is no follower minimum set by Zesk; a campaign may set its own rules.</p>,
            },
            {
              q: "How do I get started?",
              a: <p>Create a creator account, open Discover, pick a campaign and read its brief. Joining takes one click and records the rules you accepted.</p>,
            },
            {
              q: "What do I submit?",
              a: <p>The link to your published post, not a draft or a screenshot. The link must be on a platform the campaign accepts and cannot have been submitted before.</p>,
            },
            {
              q: "How are my views counted?",
              a: <p>During the pilot a Zesk reviewer verifies the view count for your post and records the evidence. That verified count is what settlement uses.</p>,
            },
            {
              q: "What if my post is rejected?",
              a: <p>The brand must give a reason, and you will see it on your submission. Resubmitting a corrected post is not available in the app yet.</p>,
            },
            {
              q: "How do withdrawals work?",
              a: <p>Add a payout account, then withdraw from your available balance. The minimum is ₹100, and one withdrawal can be in progress at a time.</p>,
            },
          ]}
        />

        <Closing title="Find your first campaign.">
          <Link className="z-btn z-btn-red" href="/register">
            Create a creator account
          </Link>
          <Link className="z-btn z-btn-outline" href="/discover">
            Browse campaigns
          </Link>
        </Closing>
      </main>
      <LandingFooter />
    </div>
  );
}
