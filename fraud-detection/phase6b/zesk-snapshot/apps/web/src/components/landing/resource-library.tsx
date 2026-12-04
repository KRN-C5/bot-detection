"use client";

import * as React from "react";
import { BadgeCheck, BookOpen, Clapperboard, FileCheck2, Hash, IndianRupee, Link2, ListChecks, Megaphone, Search, ShieldCheck, Timer, Wallet, X, type LucideIcon } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { PlatformIcon } from "@/components/os/platform-icon";

type Group = "Creators" | "Brands" | "Platforms" | "Payments";

interface Guide {
  id: string;
  group: Group;
  title: string;
  /** One line, shown on hover and under the title on touch screens. */
  blurb: string;
  icon: LucideIcon | "INSTAGRAM" | "YOUTUBE" | "TIKTOK" | "FACEBOOK";
  body: string[];
}

/** Short reference guides. Each states how Zesk works today; none of them calculates or projects earnings. */
const GUIDES: Guide[] = [
  { id: "first-campaign", group: "Creators", title: "Join your first campaign", blurb: "From Discover to joined in a minute", icon: Megaphone, body: ["Open a campaign from Discover and read its rate, per-post limits and requirements.", "Joining is free. The rules are frozen for you at the moment you join, so later edits cannot change your terms.", "Some campaigns ask you to apply first. You will see “Apply to join” on the card."] },
  { id: "submit", group: "Creators", title: "Submit a post", blurb: "Paste the live link, not a draft", icon: Link2, body: ["Publish on one of the campaign's platforms, then paste the public link to the post.", "Zesk checks that the link is on an accepted platform and has not been submitted before.", "If the campaign reviews drafts first, upload the draft and wait for approval before you publish."] },
  { id: "requirements", group: "Creators", title: "Hashtags and must-haves", blurb: "What reviewers check first", icon: Hash, body: ["Every campaign lists required hashtags, mentions and a few must-haves.", "Missing a required tag is the most common reason a post is rejected. Add them to the caption before you submit."] },
  { id: "status", group: "Creators", title: "What each status means", blurb: "Verifying, in review, approved, paid", icon: ListChecks, body: ["Being verified: a reviewer is recording your view count with evidence.", "In review: the brand is checking the post against the brief.", "Approved: tracking is running. Earnings post after the campaign settles.", "Rejected: you will see the reason and a note."] },
  { id: "brief", group: "Brands", title: "Write a brief creators can follow", blurb: "One idea, checkable rules", icon: FileCheck2, body: ["Say what to make, the tone, and what to avoid in two or three sentences.", "Turn everything you will check into a short must-have, such as “Product visible in the first 3 seconds”.", "Attach footage, logos and reference videos as resources. Mark sensitive ones as members only."] },
  { id: "rate", group: "Brands", title: "Set a rate and limits", blurb: "Rate, minimum views, per-post cap", icon: IndianRupee, body: ["The rate is what you pay per 1,000 verified views.", "Minimum views is the point a post starts to count. The per-post cap is the most one post can earn.", "Spending stops when the budget is used. A campaign cannot overspend."] },
  { id: "review", group: "Brands", title: "Review submissions quickly", blurb: "Approve in bulk, reject with a reason", icon: BadgeCheck, body: ["Reviews lists posts whose views are already verified.", "You can approve several at once. A rejection always carries a reason and a note the creator can read."] },
  { id: "lifecycle", group: "Brands", title: "Campaign lifecycle", blurb: "Draft, review, funded, live, closed", icon: Timer, body: ["A campaign is a draft until you publish it. Zesk reviews the brief, then you fund it and it goes live.", "You can pause a live campaign or close submissions. Earnings already accrued stay owed."] },
  { id: "reels", group: "Platforms", title: "Instagram Reels", blurb: "Public account, public reel link", icon: "INSTAGRAM", body: ["Submit the reel's public link from a public account.", "Keep the required tags in the caption for the whole tracking period."] },
  { id: "shorts", group: "Platforms", title: "YouTube Shorts", blurb: "Shorts link, visible view count", icon: "YOUTUBE", body: ["Submit the Shorts link. The view count must be public.", "Do not delete and re-upload: a new upload is a new post."] },
  { id: "tiktok", group: "Platforms", title: "TikTok", blurb: "Public video link", icon: "TIKTOK", body: ["Submit the public video link. Private or friends-only videos cannot be verified."] },
  { id: "facebook", group: "Platforms", title: "Facebook Reels", blurb: "Public reel from a page or profile", icon: "FACEBOOK", body: ["Submit the public reel link. The reel must stay public while it is being tracked."] },
  { id: "verification", group: "Payments", title: "How views are verified", blurb: "By a reviewer, with evidence", icon: ShieldCheck, body: ["In this pilot a Zesk reviewer checks each post and records the view count with a link to the evidence.", "Platform APIs are not connected yet, so nothing is verified automatically."] },
  { id: "fees", group: "Payments", title: "Fees", blurb: "10% for brands, 5% for creators", icon: BookOpen, body: ["Brands pay a 10% platform fee on top of the reward budget when they fund a campaign.", "Creators pay a 5% service fee, taken when an earning is settled."] },
  { id: "payouts", group: "Payments", title: "When payouts happen", blurb: "After settlement and a second check", icon: Wallet, body: ["Earnings are posted in a payout round when a campaign settles.", "A second Zesk operator releases each round. Then the money is available in the creator's wallet.", "This is a sandbox pilot: no real money moves yet."] },
  { id: "examples", group: "Creators", title: "Learn from approved examples", blurb: "Clips brands chose to share", icon: Clapperboard, body: ["Some campaign pages show approved example clips with their verified views.", "They are the fastest way to see what a brand accepts."] },
];

const GROUPS: Array<Group | "All"> = ["All", "Creators", "Brands", "Platforms", "Payments"];

export function ResourceLibrary() {
  const [query, setQuery] = React.useState("");
  const [group, setGroup] = React.useState<Group | "All">("All");
  const [open, setOpen] = React.useState<Guide | null>(null);
  const needle = query.trim().toLowerCase();
  const guides = GUIDES.filter(
    (guide) => (group === "All" || guide.group === group) && (!needle || `${guide.title} ${guide.blurb} ${guide.body.join(" ")}`.toLowerCase().includes(needle)),
  );

  return (
    <div className="lib">
      <div className="lib-tools">
        <label className="lib-search">
          <Search size={18} aria-hidden />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search guides" aria-label="Search guides" />
          {query ? (
            <button type="button" aria-label="Clear search" onClick={() => setQuery("")}>
              <X size={16} aria-hidden />
            </button>
          ) : null}
        </label>
        <div className="lib-groups" role="group" aria-label="Topic">
          {GROUPS.map((name) => (
            <button key={name} type="button" aria-pressed={group === name} onClick={() => setGroup(name)}>
              {name}
            </button>
          ))}
        </div>
      </div>

      <p className="sr-only" role="status">
        {guides.length} {guides.length === 1 ? "guide" : "guides"}
      </p>
      {guides.length === 0 ? (
        <p className="lib-empty">No guide matches “{query}”.</p>
      ) : (
        <ul className="lib-grid">
          {guides.map((guide) => (
            <li key={guide.id}>
              <button type="button" className="lib-card" onClick={() => setOpen(guide)}>
                <span className="lib-icon" aria-hidden>
                  {typeof guide.icon === "string" ? <PlatformIcon platform={guide.icon} size={22} /> : <guide.icon size={22} strokeWidth={1.75} />}
                </span>
                <span className="lib-title">{guide.title}</span>
                <span className="lib-blurb">{guide.blurb}</span>
                <span className="lib-group">{guide.group}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <DialogPrimitive.Root open={open !== null} onOpenChange={(next) => (!next ? setOpen(null) : undefined)}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="lib-overlay" />
          <DialogPrimitive.Content className="lib-sheet zesk-landing" aria-describedby={undefined}>
            <DialogPrimitive.Close className="lib-close" aria-label="Close">
              <X size={18} aria-hidden />
            </DialogPrimitive.Close>
            <p className="lib-group">{open?.group}</p>
            <DialogPrimitive.Title className="lib-sheet-title">{open?.title}</DialogPrimitive.Title>
            <ul className="lib-body">
              {open?.body.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
