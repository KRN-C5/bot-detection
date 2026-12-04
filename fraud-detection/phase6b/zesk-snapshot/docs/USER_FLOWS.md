---
status: active
verified_against: apps/web/src/app, apps/web/src/components, apps/api/src/routes
owner: product
---

# User Flows

Each flow lists the happy path, the money consequence, and the failure states that must be visible to the user.

## 1. Creator: discover to first submission

1. Visitor opens `/discover`.
2. Filters by platform, payout model, or search; filters live in the URL.
3. Opens a campaign.
4. Reads the brief, payout terms, minimum views, cap, and tracking window.
5. Signed-out visitor is asked to sign in; the intended campaign is preserved in `?next=`.
6. Signed-in creator ticks the rule-version acknowledgement and joins.
7. Membership stores the exact rule version.
8. Creator publishes the clip on the platform.
9. Creator pastes the canonical post URL on the campaign page.
10. API normalises the URL, rejects duplicates, and creates a submission in `VERIFICATION_REQUIRED`.
11. Creator sees the submission in `/app/submissions` with “manual evidence” labelled.

Failure states:

- Campaign not active → join and submit disabled with a reason.
- Rules changed → `CAMPAIGN_VERSION_CONFLICT`, reload required.
- Not a member → `CREATOR_NOT_ELIGIBLE`.
- Duplicate URL → `DUPLICATE_SUBMISSION`.
- Wrong platform → `UNSUPPORTED_PLATFORM`.
- Invalid URL → inline field error.

## 2. Creator: verification to money

1. Admin opens the verification queue.
2. Admin opens the post, records evidence URL, observed views, publish date, and a note.
3. Submission moves to `PENDING_REVIEW` with `verificationSource=MANUAL`.
4. Brand reviews and approves, or rejects with a reason code and note.
5. Campaign ends; the scheduler or an admin closes submissions.
6. Finance calculates settlement. Each approved submission is priced against its frozen rules.
7. A payout round is posted; a second operator releases it.
8. Creator’s pending balance becomes available.
9. Creator opens `/app/wallet`, sees the ledger entries and the earning.
10. Creator adds a payout account if none exists.
11. Creator requests a withdrawal; the balance is reserved, then the sandbox payout succeeds.
12. Creator sees the completed withdrawal and the new balance.

Visible guarantees:

- Every amount is labelled INR and shown with two paise digits.
- Pending, held, processing, and available are separate numbers.
- “Sandbox money — no live payouts” appears on every money screen.
- The service fee is explained before joining, not after earning.

## 3. Creator: rejection

1. Brand rejects with a reason code and a note.
2. Submission shows `REJECTED` and the note in `/app/submissions`.
3. No earning is created.
4. Creator can submit a different URL; the rejected URL stays rejected.

## 4. Brand: create and fund a campaign

1. Brand signs in and lands on `/brand`.
2. Clicks “New campaign”.
3. Writes the brief, chooses content type and visibility.
4. Sets reward budget, CPM rate, per-post cap, minimum views, tracking days.
5. Chooses platforms, hashtags, mentions, and dates.
6. Preview rail shows budget, 10% brand fee, total at funding, and the platforms.
7. Saves a draft or submits for platform review.
8. Admin approves the brief.
9. Brand funds the campaign. Sandbox funding captures immediately; live funding opens Razorpay checkout.
10. Campaign becomes `ACTIVE` only after the funding journal posts.
11. Brand sees the campaign on the dashboard with budget and allocation.

Failure states:

- Budget below ₹5,000 → field error.
- End date before start → field error.
- No platform → field error.
- Campaign not approved → funding action hidden.
- Quote expired → new quote required.
- Payment failed → campaign stays unfunded; retry allowed.

## 5. Brand: review work

1. Brand opens `/brand/review`.
2. Sees tabs for pending, awaiting verification, approved, rejected.
3. Pending item shows creator, campaign, platform, verified views, evidence source, and the post link.
4. Approve requires verification to be complete.
5. Reject requires a reason code and a note of at least three characters.
6. Decision uses `expectedVersion`; a stale decision returns 409 and reloads.
7. Approved work enters the tracking window.
8. Brand cannot approve its own verification; only an admin can verify.

## 6. Admin: campaign approval

1. Admin opens `/admin`, Campaigns tab.
2. Reviews the brief, rules, budget, and dates.
3. Approves or rejects with a reason of at least five characters.
4. Decision is written to the audit log.
5. Brand sees the new status.

## 7. Admin: manual verification

1. Admin opens Submissions tab.
2. Selects a submission in `VERIFICATION_REQUIRED`.
3. Enters evidence URL, observed views, publish date, and a note.
4. UI warns: “This is a human attestation, not an API reading. Do not record estimated views.”
5. Submission moves to `PENDING_REVIEW`.
6. The evidence URL is stored on the metric snapshot.

## 8. Admin: settlement and release

1. Admin opens Campaigns tab and selects “Calculate settlement”.
2. API locks the budget row and prices every approved submission.
3. Round status becomes `POSTED`; totals are shown.
4. A second admin releases the round.
5. Creator balances move from pending to available.
6. Ledger tab shows each journal with debit and credit entries and a balanced badge.

Maker-checker rule: the operator who posts the round cannot release it. The API rejects the same actor with `MAKER_CHECKER_REQUIRED`, the console shows “Awaiting second operator”, and a finance operator with `payout:release` completes the release.

## 9. Admin: ledger inspection

1. Admin opens Ledger tab.
2. Each card is one journal: kind, reference, timestamp, and entries.
3. Debit and credit totals are computed in the browser with BigInt.
4. An out-of-balance journal is highlighted in red.
5. No edit or delete action exists.

## 10. Signed-in role mismatch

- A brand opening `/app` sees an explanation and a link to `/brand`.
- A creator opening `/brand` sees an explanation and a link to `/app`.
- An admin can open both.
- The server still enforces permissions; the UI message is not the control.

## 11. Session expiry

1. Access token expires after 15 minutes.
2. The web client calls `/auth/refresh` once.
3. On success the request retries transparently.
4. On failure the user is sent to `/login?next=<current path>`.
5. A revoked session never loops.

## 12. Empty states

- No campaigns → “No campaigns match these filters” with a reset action.
- No submissions → explains join, publish, submit.
- No wallet entries → explains that earnings appear after settlement.
- No payout account → withdrawal dialog offers to add one.
- No payout rounds → explains that rounds appear after settlement.

## 13. Accessibility path

- Every form control has a label and an error message tied to the field.
- Dialogs trap focus and close on Escape.
- Status is never conveyed by colour alone; a text badge accompanies it.
- Money is rendered as text, not an image.
- The primary action is reachable by keyboard in every flow.
