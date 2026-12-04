"use client";

import { NativeSelect } from "@/components/os/select";
import { lazy, Suspense, useRef, useState } from "react";
import { AppearanceSettings, usePreferences } from "@/components/preferences";
import {
  Button, Card,
  EmptyState, FieldError, Input, Label, Money, Progress, Skeleton, StatusBadge,
} from "@/components/primitives";

const RulesDialog = lazy(() => import("./rules-dialog"));

const snippet = '<StatusBadge status="PENDING_REVIEW" />';

export function FoundationGallery() {
  const [rulesOpen, setRulesOpen] = useState(false);
  const rulesTrigger = useRef<HTMLButtonElement>(null);
  const [compact, setCompact] = useState(false);
  const [balance, setBalance] = useState("ready");
  const [post, setPost] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { reducedMotion } = usePreferences();

  return <div className="space-y-6">
    <section aria-labelledby="appearance" className="grid items-start gap-4 sm:grid-cols-2">
      <div><h2 id="appearance" className="text-xl font-semibold">Preview settings</h2><AppearanceSettings /></div>
      <div>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={compact} onChange={e => setCompact(e.target.checked)} />360px preview</label>
        <p className="text-sm text-muted">Motion preference · {reducedMotion ? "Reduced" : "Standard"}</p>
      </div>
    </section>
    <div className={compact ? "max-w-[360px] space-y-4" : "grid items-start gap-4 md:grid-cols-2"}>
      <Card className="min-w-0 space-y-4 p-5">
        <h2 className="text-xl font-semibold">Campaign terms</h2>
        <p>₹90 per 1,000 verified views</p>
        <div><p className="mb-2 text-sm text-muted">42% of the budget allocated</p><Progress value={42} /></div>
        <Button ref={rulesTrigger} variant="primary" aria-haspopup="dialog" onClick={() => setRulesOpen(true)}>Read rules</Button>
        {rulesOpen && <Suspense fallback={<p role="status">Loading rules…</p>}>
          <RulesDialog onClose={() => setRulesOpen(false)} restoreFocus={() => rulesTrigger.current?.focus()} />
        </Suspense>}
      </Card>
      <Card className="min-w-0 space-y-4 p-5">
        <h2 className="text-xl font-semibold">Submission review</h2>
        <div className="flex flex-wrap gap-2">{["DRAFT","PENDING_REVIEW","APPROVED","REJECTED","PAID"].map(s => <StatusBadge key={s} status={s} />)}</div>
        <form noValidate onSubmit={e => {
          e.preventDefault();
          let valid = false;
          try { valid = ["https:", "http:"].includes(new URL(post).protocol); } catch { /* Incomplete URL */ }
          setError(valid ? "" : "Enter the full post link, including https://.");
          setNotice(valid ? "Link format verified." : "");
        }}>
          <Label htmlFor="post">Published post link</Label>
          <Input id="post" type="url" value={post} aria-invalid={Boolean(error)} aria-describedby={error ? "post-error" : undefined} onChange={e => setPost(e.target.value)} />
          <FieldError id="post-error" message={error} />
          <Button className="mt-3" variant="outline">Check link</Button>
        </form>
      </Card>
      <Card className="min-w-0 space-y-4 p-5">
        <h2 className="text-xl font-semibold">Available balance</h2>
        <label className="block text-sm">Preview state<NativeSelect className="app-input mt-1" value={balance} onChange={e => setBalance(e.target.value)}>
          <option value="ready">Confirmed</option><option value="loading">Loading</option><option value="error">Failed</option><option value="empty">Empty history</option>
        </NativeSelect></label>
        {balance === "ready" && <Money minor="12500000" className="text-3xl font-semibold" />}
        {balance === "loading" && <div role="status"><span className="sr-only">Loading balance</span><Skeleton className="h-9 w-40" /></div>}
        {balance === "error" && <div role="status"><p>Balance unavailable.</p><Button variant="outline" onClick={() => setBalance("ready")}>Retry preview</Button></div>}
        {balance === "empty" && <EmptyState title="No payouts yet" description="Your first posted payout will appear here." />}
        <div><Button variant="primary" disabled>Withdraw in preview</Button></div>
      </Card>
      <Card className="min-w-0 space-y-4 p-5">
        <h2 className="text-xl font-semibold">Accessibility checks</h2>
        <p>Tab to Read rules. Open with Enter. Escape closes the dialog and returns focus. Each review state has a text label and icon.</p>
        <pre className="whitespace-pre-wrap break-all rounded-lg bg-paper-2 p-3 text-xs"><code>{snippet}</code></pre>
        <Button variant="outline" onClick={async () => {
          try { await navigator.clipboard.writeText(snippet); setNotice("Usage copied."); }
          catch { setNotice("Select the usage snippet to copy it."); }
        }}>Copy usage</Button>
      </Card>
    </div>
    <p role="status">{notice}</p>
  </div>;
}
