import type { Metadata } from "next";
import { FoundationGallery } from "./samples";

export const metadata: Metadata = { title: "Component gallery", robots: { index: false, follow: false } };

export default function ComponentsPage() {
  return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-16">
    <header className="mb-8 max-w-2xl border-b border-line-light pb-6">
      <h1 className="font-display text-4xl font-semibold tracking-tight">Component gallery</h1>
      <p className="mt-3 text-muted">Test Zesk’s controls with campaign terms, review states and wallet balances.</p>
    </header>
    <FoundationGallery />
  </main>;
}
