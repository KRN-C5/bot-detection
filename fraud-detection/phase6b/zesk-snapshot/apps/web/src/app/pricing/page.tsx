import type { Metadata } from "next";
import Link from "next/link";
import { LandingNav } from "@/components/landing/landing-nav";
import { Closing, LandingFooter } from "@/components/landing/parts";
import { ResourceLibrary } from "@/components/landing/resource-library";
import "../styles/landing.css";
import "../styles/landing-v2.css";

export const metadata: Metadata = {
  title: "Resources",
  description: "Short guides for creators and brands: joining and submitting, briefs, platform rules, verification, fees and payouts.",
};

/** A searchable library of short guides. Reference only: no calculators or earnings estimators. */
export default function ResourcesPage() {
  return (
    <div className="zesk-landing">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <LandingNav current="resources" />
      <main id="main">
        <section className="lib-hero" aria-labelledby="lib-title">
          <div className="l-wrap">
            <h1 id="lib-title">Resources</h1>
            <ResourceLibrary />
          </div>
        </section>
        <Closing title="Ready when you are.">
          <Link className="z-btn z-btn-red" href="/discover">
            Browse campaigns
          </Link>
          <Link className="z-btn z-btn-outline" href="/register?role=brand">
            Launch a campaign
          </Link>
        </Closing>
      </main>
      <LandingFooter />
    </div>
  );
}
