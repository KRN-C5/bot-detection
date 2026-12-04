---
status: active
verified_against: apps/api/src/routes/wallet.ts, apps/api/src/routes/campaigns.ts, apps/api/src/app.ts, packages/financial-engine/src/journals.ts
owner: payments
---

# Payment Flows

CLIPX never holds third-party funds. Brand money is collected against a specific campaign, creator rewards are liabilities until paid out, and platform fees are recognised separately. Every movement below is an immutable double-entry journal in integer paise. PostgreSQL is the only financial truth.

## 1. Funding a campaign (sandbox and live)

### Preconditions

- Campaign is `APPROVED` or `FUNDING_REQUIRED`.
- A quote exists and has not expired.
- The quote was calculated on the server from the frozen rule version.

### Sequence

1. Brand requests `POST /api/v1/campaigns/:id/funding/quote` with `rewardBudgetMinor`.
2. API validates the budget against the campaign rules, calculates `brandFeeMinor` at 1000 bps (10%), and stores a `PaymentQuote` with `expiresAt`.
3. Brand requests `POST /api/v1/campaigns/:id/funding/order` with `quoteId` and `method`.
4. API creates a `PaymentOrder` with a server-generated amount. The client never supplies the amount.
5. **Sandbox:** the deterministic adapter marks the order captured immediately and the funding journal posts.
6. **Live:** Razorpay Orders creates a provider order; the browser completes checkout; the signed webhook captures the payment.

### Journal on capture

| Account | Code | Direction | Amount |
|---|---|---|---|
| Razorpay clearing | 1000 | DEBIT | reward budget + brand fee |
| Campaign unallocated reward funds | 2010 | CREDIT | reward budget |
| Deferred platform fees | 3000 | CREDIT | brand fee |

Invariant: total debits equal total credits. The brand fee is never spendable as creator reward budget.

### Webhook handling

- Signature is verified with `RAZORPAY_WEBHOOK_SECRET` over the raw body.
- `WebhookEvent` has a unique `(provider, providerEventId)` constraint, so replays are ignored.
- `postFunding` uses `funding:<paymentOrderId>` as the idempotency key.
- Campaign activation, order capture, quote acceptance, and the journal post in one transaction.
- A webhook for an unknown order is stored but does not move money.

### Failure and expiry

- Expired quote: order creation returns `QUOTE_EXPIRED`; the brand requests a new quote.
- Payment failed: order stays `FAILED`; no journal posts; the campaign stays unfunded.
- Amount mismatch: webhook amount is compared with the stored order amount before capture; mismatch raises an incident and does not post.
- Duplicate capture: idempotency key returns the existing transaction.

## 2. Reward allocation at settlement

Settlement is a two-step, maker-checker flow.

1. Finance requests `POST /api/v1/admin/campaigns/:id/settle`.
2. `settleCampaign` locks the campaign budget row with `SELECT … FOR UPDATE`.
3. For each approved submission, the latest verified view snapshot is priced with the frozen CPM rule version.
4. Per-post cap, per-creator cap, minimum views, remaining campaign budget, and previous allocations are applied.
5. A `RewardCalculation` and `RewardAllocation` are written.
6. The allocation journal posts:

| Account | Code | Direction | Amount |
|---|---|---|---|
| Campaign unallocated reward funds | 2010 | DEBIT | gross |
| Creator pending earnings | 2100 | CREDIT | net |
| Creator fee revenue | 3020 | CREDIT | 5% fee |

7. The payout round becomes `POSTED`. A second operator must release it.

Settlement is idempotent by `(campaignId, roundNumber)` and by `allocation:<allocationId>`.

## 3. Release to creator available balance

`POST /api/v1/admin/payout-rounds/:id/release` requires `payout:release` and a different operator from the one who posted the round (maker-checker). The API returns `MAKER_CHECKER_REQUIRED` otherwise.

For each creator with a net allocation:

| Account | Code | Direction | Amount |
|---|---|---|---|
| Creator pending earnings | 2100 | DEBIT | net |
| Creator available earnings | 2120 | CREDIT | net |

The earning rows move from `PENDING_SETTLEMENT` to `AVAILABLE`, and the round becomes `CLOSED`. The journal key is `settlement:<roundId>:<creatorId>`, so a replay cannot double-credit.

## 4. Withdrawal (sandbox)

### Preconditions

- `SANDBOX_WITHDRAWALS` feature flag is enabled.
- A verified payout account belongs to the creator.
- No other withdrawal is `REQUESTED`, `UNDER_REVIEW`, or `PROCESSING`.
- Available balance (account 2120) covers the amount.
- `Idempotency-Key` header is present.

### Sequence

1. API checks the available balance inside a transaction.
2. Creates a `Withdrawal` in `PROCESSING`.
3. Reservation journal:

| Account | Code | Direction | Amount |
|---|---|---|---|
| Creator available earnings | 2120 | DEBIT | amount |
| Creator withdrawals payable | 2130 | CREDIT | amount |

4. Sandbox adapter returns a deterministic success reference.
5. Payout success journal:

| Account | Code | Direction | Amount |
|---|---|---|---|
| Creator withdrawals payable | 2130 | DEBIT | amount |
| RazorpayX clearing | 1010 | CREDIT | amount |

6. Withdrawal becomes `SUCCEEDED`, a notification is written, and the audit log records the actor and request ID.
7. Replaying the same `Idempotency-Key` returns the stored response with the original request ID and does not debit again.

### Live withdrawal (blocked)

Live payouts require all of the following:

- `ALLOW_LIVE_PAYMENTS=1`
- `APP_ENV=production`
- `RAZORPAY_MODE=live`
- Valid RazorpayX account and product approval
- Preflight check that payout API credentials are present and the account is active
- A second operator approval for amounts above the configured threshold

Until then the API refuses live mode at boot.

## 5. Payout failure

If the provider reports failure after reservation:

| Account | Code | Direction | Amount |
|---|---|---|---|
| Creator withdrawals payable | 2130 | DEBIT | amount |
| Creator available earnings | 2120 | CREDIT | amount |

The withdrawal becomes `FAILED` with the provider reason. The balance is restored exactly once by the `payout-failure:<withdrawalId>` key.

## 6. Refunds

A refund is allowed only from unallocated campaign funds. Allocated creator earnings are never clawed back by a brand refund.

| Account | Code | Direction | Amount |
|---|---|---|---|
| Campaign unallocated reward funds | 2010 | DEBIT | refund |
| Refund liability | 2200 | CREDIT | refund |

The refund then settles through the provider and the liability is cleared. Refund creation requires a reason code and an audit entry.

## 7. Reconciliation

Daily job (production topology):

1. Fetch Razorpay payments and RazorpayX payouts for the previous day.
2. Match provider IDs to `PaymentOrder` and `Withdrawal`.
3. Compare provider amounts with ledger amounts.
4. Any mismatch creates a `ReconciliationItem` and a `RECONCILIATION_ADJUSTMENT` journal only after maker-checker approval.
5. The job never edits or deletes existing journals.

## 8. Fee treatment

- Brand fee: 10% of reward budget, charged at funding, recognised as deferred revenue then brand fee revenue.
- Creator service fee: 5% of gross reward, deducted at allocation and credited to creator fee revenue.
- Payment processing fees: recorded as an expense when the provider invoice is reconciled, never netted silently against creator rewards.
- All fees are integer paise; basis-point maths floors, and the remainder stays with the platform only where the rule explicitly says so.

## 9. What is deliberately not implemented

- Live Razorpay Route split settlements.
- Live RazorpayX payouts.
- TDS withholding automation.
- Multi-currency.
- Instant payouts.
- Refund automation from the UI.

These are phase D items and stay disabled until the compliance checklist is complete.
