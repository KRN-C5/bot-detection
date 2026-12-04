import type { Metadata } from "next";
import Link from "next/link";
import { ChartColumn, ListChecks, Plus, Wallet } from "lucide-react";
import { LandingNav } from "@/components/landing/landing-nav";
import { Closing, LandingFooter, PageHero, Questions } from "@/components/landing/parts";
import "../styles/landing.css";

export const metadata: Metadata = {
  title: "For agencies",
  description: "Manage clipping and organic UGC campaigns for your clients in one place.",
};

export default function AgenciesPage() {
  return (
    <div className="zesk-landing">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <LandingNav current="agencies" />
      <main id="main">
        <PageHero
          title="Clipping and organic UGC for every client, in one place."
          lead="Set up campaigns, review creator posts and report spend for each client you manage. Tell us about your agency and we will walk you through it."
        >
          <Link className="z-btn z-btn-cream" href="/book?for=agency">
            Book a demo
          </Link>
          <Link className="z-btn z-btn-line" href="/pricing">
            See pricing
          </Link>
        </PageHero>

        <section className="types" aria-labelledby="agency-flow-title">
          <div className="l-wrap">
            <h2 id="agency-flow-title">How an agency works on Zesk.</h2>
            <ol className="flow-list">
              <li>
                <h3>Each client is its own workspace</h3>
                <p>Campaigns, budgets, submissions and spend belong to the client, so nothing mixes between accounts.</p>
              </li>
              <li>
                <h3>You write and run the campaigns</h3>
                <p>Brief, platforms, required tags, rate per 1,000 views, per-post cap and dates. Zesk reviews each campaign before it is funded.</p>
              </li>
              <li>
                <h3>You review what creators post</h3>
                <p>Every submission arrives with its link checked and its views verified. Approve it or reject it with a reason.</p>
              </li>
              <li>
                <h3>Each client sees their own numbers</h3>
                <p>Budget funded, allocated to creators, reserved and remaining, campaign by campaign.</p>
              </li>
            </ol>
          </div>
        </section>

        <section className="checks" aria-labelledby="agency-facts-title">
          <div className="l-wrap">
            <h2 id="agency-facts-title">What is ready, and what is being built.</h2>
            <div className="status-grid">
              <article className="status-live" aria-labelledby="status-live-title">
                <h3 id="status-live-title">Working today</h3>
                <p className="status-note">In the product now, for each brand workspace.</p>
                <div className="ws">
                  <p className="ws-head">
                    <span aria-hidden="true" />
                    Brand workspace
                  </p>
                  <ul className="ws-actions" aria-label="Brand workspace actions">
                    <li>
                      <Plus aria-hidden size={18} />
                      Create campaign
                    </li>
                    <li>
                      <Wallet aria-hidden size={18} />
                      Fund budget
                    </li>
                    <li>
                      <ListChecks aria-hidden size={18} />
                      Review posts
                    </li>
                    <li>
                      <ChartColumn aria-hidden size={18} />
                      Track spend
                    </li>
                  </ul>
                  <p className="ws-label" id="ws-roles-label">
                    Separate permissions
                  </p>
                  <dl className="ws-roles" aria-labelledby="ws-roles-label">
                    <div>
                      <dt>Reviewer</dt>
                      <dd>Review posts</dd>
                    </div>
                    <div>
                      <dt>Funder</dt>
                      <dd>Fund campaigns</dd>
                    </div>
                  </dl>
                  <p className="ws-label" id="ws-audit-label">
                    Audit trail
                  </p>
                  <ul className="ws-audit" aria-labelledby="ws-audit-label">
                    <li>Post approved</li>
                    <li>Post rejected</li>
                    <li>Payout released</li>
                  </ul>
                </div>
              </article>

              <article className="status-planned" aria-labelledby="status-planned-title">
                <h3 id="status-planned-title">Being built for agencies</h3>
                <p className="status-note">Planned. Not in the product yet.</p>
                <div className="branch" aria-hidden="true">
                  <span className="branch-root">One sign-in</span>
                  <ul className="branch-leaves">
                    <li>
                      <span>Client A</span>
                    </li>
                    <li>
                      <span>Client B</span>
                    </li>
                    <li>
                      <span>Client C</span>
                    </li>
                  </ul>
                </div>
                <p className="branch-caption">One sign-in that opens each client workspace you are authorised to manage.</p>
                <ul className="planned-list" aria-label="Also planned">
                  <li>Cross-client reporting</li>
                  <li>In-app invites for teammates and clients</li>
                </ul>
              </article>
            </div>

            <div className="econ">
              <h3 className="sr-only">The economics</h3>
              <div className="econ-main">
                <p className="econ-flow">
                  <span>Client-funded reward budget</span>
                  <span className="econ-arrow" aria-hidden="true">
                    →
                  </span>
                  <span className="sr-only">, from which</span>
                  <span>Creators paid per 1,000 verified views</span>
                </p>
                <p className="econ-fee">
                  <strong>10%</strong> Zesk platform fee on the reward budget
                </p>
              </div>
              <p className="econ-own">You set your own agency fee with your client.</p>
            </div>
          </div>
        </section>

        <Questions
          title="Agency questions"
          items={[
            {
              q: "Can I manage several clients from one login today?",
              a: <p>Not yet. Each client has its own workspace and sign-in for now. Switching between clients from one account is the next piece we are building, and the demo covers the timeline.</p>,
            },
            {
              q: "Who funds the campaigns?",
              a: <p>The client workspace funds its own reward budget plus the 10% platform fee. During the pilot funding runs through a sandbox, so no real money moves.</p>,
            },
            {
              q: "Can my client see what I approve?",
              a: <p>Yes. Reviews are recorded with who made the decision and when, and the client workspace shows its submissions and spend.</p>,
            },
            {
              q: "What happens after I book a demo?",
              a: <p>Your request is saved and someone from Zesk replies by email to arrange a time. The form does not book a calendar slot by itself.</p>,
            },
          ]}
        />

        <Closing title="Show us how you work with clients.">
          <Link className="z-btn z-btn-red" href="/book?for=agency">
            Book a demo
          </Link>
        </Closing>
      </main>
      <LandingFooter />
    </div>
  );
}
