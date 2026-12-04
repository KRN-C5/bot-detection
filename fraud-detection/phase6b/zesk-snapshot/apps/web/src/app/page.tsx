import type { Metadata } from "next";
import { preload } from "react-dom";
import { LandingNav } from "@/components/landing/landing-nav";
import { LandingFooter, Questions } from "@/components/landing/parts";
import { buildHomeData } from "@/components/landing/home/data";
import { BrandIntel, BrandLaunch, Closing, CreatorStory, Ecosystem, Hero } from "@/components/landing/home/scenes";
import { Showcase } from "@/components/landing/home/showcase";
import { readCatalog } from "@/lib/server-api";
import { SITE_URL } from "@/lib/site";
import "./styles/landing.css";
import "./styles/landing-home.css";

const TITLE = "Zesk: attention has value";
const DESCRIPTION = "Brands fund short-form video campaigns. Creators post on their own accounts and are paid a set rate for every thousand verified views.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Zesk",
    title: TITLE,
    description: DESCRIPTION,
    locale: "en_IN",
    images: [{ url: "/art/og.jpg", width: 1200, height: 630, alt: "A red Zesk billboard above a busy Mumbai street" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/art/og.jpg"] },
};
export const dynamic = "force-dynamic";

const QUESTIONS = [
  {
    q: "How are views verified?",
    text: "A Zesk reviewer checks each post and records the view count with evidence. Platform statistics are not connected in this pilot.",
  },
  {
    q: "What counts as a payable view?",
    text: "A view on an approved post that passed verification, above the campaign's minimum and within its per-post cap and budget.",
  },
  { q: "Can a campaign overspend?", text: "No. Rewards are allocated from the funded budget and stop when it is used." },
  { q: "Is real money moving?", text: "Not yet. This is a sandbox pilot: funding and payouts run through a test adapter." },
];

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${SITE_URL}/#org`, name: "Zesk", url: SITE_URL, logo: `${SITE_URL}/art/og.jpg` },
    { "@type": "WebSite", "@id": `${SITE_URL}/#site`, url: SITE_URL, name: "Zesk", description: DESCRIPTION, publisher: { "@id": `${SITE_URL}/#org` }, inLanguage: "en-IN" },
    {
      "@type": "FAQPage",
      mainEntity: QUESTIONS.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: item.text } })),
    },
  ],
};

export default async function HomePage() {
  // The headline is set in the brand face and is the largest paint: fetch the font with the document.
  preload("/fonts/zesk-archivo.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  const catalog = await readCatalog({ limit: 12 });
  const data = buildHomeData(catalog?.items ?? [], catalog?.total ?? 0);

  return (
    <div className="zesk-landing">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <LandingNav current="home" />

      <main id="main">
        {/* The poster opens onto the product. */}
        <Hero data={data} />
        {/* One creator's clip, from Discover to a payout. */}
        <CreatorStory data={data} />
        {/* The other side of the marketplace. */}
        <BrandLaunch data={data} />
        <BrandIntel data={data} />
        {/* Hands on, without an account. */}
        {data.campaigns.length >= 3 ? <Showcase data={data} /> : null}
        {/* The line that joins everyone. */}
        <Ecosystem />
        <Questions title="Before you ask" items={QUESTIONS.map((item) => ({ q: item.q, a: <p>{item.text}</p> }))} />
        <Closing />
      </main>

      <LandingFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
    </div>
  );
}
