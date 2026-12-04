import type { Metadata } from "next";
import { LandingNav } from "@/components/landing/landing-nav";
import { InquiryForm } from "@/components/landing/inquiry-form";
import { LandingFooter } from "@/components/landing/parts";
import "../styles/landing.css";

export const metadata: Metadata = {
  title: "Book a call",
  description: "Tell us about your business and the campaign you have in mind.",
};

export default async function BookPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const audience = params.for === "agency" ? "AGENCY" : "BRAND";

  return (
    <div className="zesk-landing">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <LandingNav current="book" />
      <main id="main" className="book">
        <div className="l-wrap book-grid">
          <header>
            <h1>{audience === "AGENCY" ? "Book a demo for your agency." : "Book a call about your campaign."}</h1>
            <p>
              {audience === "AGENCY"
                ? "A few questions about your agency and your clients, so the demo covers what you need."
                : "A few questions about your brand and what you want to run, so the call is useful from the first minute."}
            </p>
            <ul>
              <li>Takes about three minutes.</li>
              <li>We reply by email to arrange a time.</li>
              <li>Nothing is booked or charged by sending this.</li>
            </ul>
          </header>
          <InquiryForm audience={audience} key={audience} />
        </div>
      </main>
      <LandingFooter />
    </div>
  );
}
