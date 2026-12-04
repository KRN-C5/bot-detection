"use client";

import Link from "next/link";

export default function CampaignError({ reset }: { reset: () => void }) {
  return <main className="mx-auto max-w-xl space-y-5 p-8">
    <h1 className="text-3xl font-semibold">Campaign unavailable</h1>
    <p>We couldn’t load the brief. Try again to see its current terms.</p>
    <button className="app-input" onClick={reset}>Try again</button>
    <Link className="underline" href="/discover">Back to Discover</Link>
  </main>;
}
