---
status: active
verified_against: packages/financial-engine/src, tests/financial/ledger-integrity.test.ts
owner: finance
---

# Financial Ledger

Double-entry, immutable, append-only. Amounts in paise. Every journal balances before it is stored.

## 1. Chart of accounts

| Code | Name | Class | Normal balance |
|---|---|---|---|
| `1000` | Razorpay clearing | Asset | Debit |
| `1010` | RazorpayX clearing | Asset | Debit |
| `2000` | Brand funding liability | Liability | Credit |
| `2010` | Campaign unallocated reward funds | Liability | Credit |
| `2020` | Campaign reserved commitments | Liability | Credit |
| `2100` | Creator pending earnings | Liability | Credit |
| `2110` | Creator held earnings | Liability | Credit |
| `2120` | Creator available earnings | Liability | Credit |
| `2130` | Creator withdrawals payable | Liability | Credit |
| `2200` | Refund liability | Liability | Credit |
| `2300` | Tax withholding payable | Liability | Credit |
| `3000` | Deferred platform fees | Revenue | Credit |
| `3010` | Brand platform fee revenue | Revenue | Credit |
| `3020` | Creator service fee revenue | Revenue | Credit |
| `4000` | Payment processing expense | Expense | Debit |
| `4010` | Payout expense | Expense | Debit |
| `5000` | Reconciliation adjustment | Equity | Either |

An accountant must approve this chart before live money. Codes are stable. Names may change.

## 2. Posting rules

Every transaction has:

- `id`, `kind`, `reference_type`, `reference_id`
- `idempotency_key`, unique
- `currency`, `effective_at`, `created_by`
- `calculation_version` when a reward calculation is involved
- entries whose debits equal credits

No transaction updates an earlier transaction. A correction is a new transaction with `reference_type = 'CORRECTION'` pointing at the original.

## 3. Event patterns

Amounts below use a ₹50,000 campaign with a 10% brand fee.

### 3.1 Campaign funding confirmed

Brand pays ₹55,000: ₹50,000 reward budget plus ₹5,000 platform fee.

```
DEBIT  1000 Razorpay clearing              5,500,000
CREDIT 2010 Campaign unallocated funds     5,000,000
CREDIT 3000 Deferred platform fees           500,000
```

Deferred, because the fee is earned as work is delivered.

### 3.2 Reward reservation

A fixed-post campaign reserves ₹500 before promising a deliverable.

```
DEBIT  2010 Campaign unallocated funds       50,000
CREDIT 2020 Campaign reserved commitments    50,000
```

### 3.3 Reward allocation after approval

A submission earns ₹10,000 gross, 5% creator fee, net ₹9,500.

```
DEBIT  2020 Campaign reserved commitments   1,000,000
CREDIT 2100 Creator pending earnings          950,000
CREDIT 3020 Creator service fee revenue        50,000
```

If no reservation existed, debit `2010` instead. The invariant allows either, never both.

### 3.4 Fee recognition

When the reward becomes payable, the brand fee share is earned.

```
DEBIT  3000 Deferred platform fees            100,000
CREDIT 3010 Brand platform fee revenue        100,000
```

The ₹5,000 fee is recognized proportionally: 20% of the budget delivered means 20% of the fee.

### 3.5 Settlement to available

```
DEBIT  2100 Creator pending earnings          950,000
CREDIT 2120 Creator available earnings        950,000
```

### 3.6 Hold

```
DEBIT  2100 Creator pending earnings          950,000
CREDIT 2110 Creator held earnings             950,000
```

Release reverses it. A hold never deletes an obligation.

### 3.7 Withdrawal reservation

Creator requests ₹5,000.

```
DEBIT  2120 Creator available earnings        500,000
CREDIT 2130 Creator withdrawals payable       500,000
```

### 3.8 Payout success

```
DEBIT  2130 Creator withdrawals payable       500,000
CREDIT 1010 RazorpayX clearing                500,000
```

Then clearing settles against the bank:

```
DEBIT  1010 RazorpayX clearing                500,000
CREDIT 1000 Razorpay clearing                 500,000
```

### 3.9 Payout failure

Reverses 3.7.

```
DEBIT  2130 Creator withdrawals payable       500,000
CREDIT 2120 Creator available earnings        500,000
```

### 3.10 Refund

Only unallocated, unreserved funds are refundable.

```
DEBIT  2010 Campaign unallocated funds      2,000,000
CREDIT 2200 Refund liability                2,000,000
```

Then:

```
DEBIT  2200 Refund liability                2,000,000
CREDIT 1000 Razorpay clearing               2,000,000
```

A refund can never touch `2020`, `2100`, `2110`, or `2120`.

## 4. Worked acceptance example

Campaign: ₹50,000 budget, 10% brand fee, 5% creator fee, ₹100 CPM, ₹10,000 per-video cap.

1. Funding: ₹55,000 captured. `2010` = 5,000,000. `3000` = 500,000.
2. Submission approved with 125,000 eligible views.
3. Gross cumulative: `floor(125000 * 10000 / 1000)` = 1,250,000 paise = ₹12,500.
4. Cap: 1,000,000 paise = ₹10,000.
5. Creator fee 5%: 50,000 paise = ₹500.
6. Net: 950,000 paise = ₹9,500.
7. Journal: debit `2020` 1,000,000; credit `2100` 950,000; credit `3020` 50,000.
8. Brand fee earned: debit `3000` 100,000; credit `3010` 100,000.
9. After hold release: `2120` = 950,000.
10. Withdrawal ₹5,000: `2120` = 450,000, `2130` = 500,000.
11. Payout success: `2130` = 0, `1010` = 500,000.
12. Campaign capacity left: `2010` = 5,000,000 minus 1,000,000 = 4,000,000 paise = ₹40,000.

Expected final state matches the brief's step 29.

## 5. Invariants checked on every post

1. Debits equal credits for the transaction.
2. Every entry amount is positive.
3. Currency matches across the transaction.
4. Referenced accounts exist and are active.
5. No account balance violates its class sign convention.
6. Campaign: `reserved + allocated <= budget`.
7. Creator: available balance never negative from ordinary withdrawals.
8. Idempotency key is new, or the request is an exact replay.

A violation aborts the transaction and raises an alert.

## 6. Projections

`balance_projections` stores, per account, `debit_total`, `credit_total`, and `balance`, updated in the same transaction as the journal. A nightly job recomputes from `ledger_entries` and compares. A mismatch blocks money mutations for the affected accounts and opens an incident.

## 7. Reconciliation

Daily run:

1. Sum ledger entries by account and compare to projections.
2. Compare Razorpay payments and refunds to `payment_orders` and `ledger_transactions`.
3. Compare RazorpayX payouts to `withdrawals` and `payout_attempts`.
4. Compare campaign budget columns to ledger accounts `2010` and `2020`.
5. Compare creator balances to `2100`, `2110`, `2120`, `2130`.
6. Write `reconciliation_items` for every mismatch with a reason and amount.
7. Alert. Do not auto-correct. Correction requires a maker-checker journal.

## 8. Reporting

| Report | Source |
|---|---|
| Gross marketplace volume | Sum of confirmed funding |
| Reward obligations outstanding | `2100` + `2110` + `2120` + `2130` |
| Platform fee revenue recognized | `3010` + `3020` |
| Deferred fees | `3000` |
| Cash at provider | `1000` + `1010` |
| Refund liability | `2200` |
| Tax liability | `2300` |

Marketplace volume is not revenue. Revenue is not profit. Reports label which is which.

## 9. Controls

1. Only `financial-engine` writes entries. ESLint and review enforce it.
2. Adjustments require two users. The second approval is a separate request.
3. No admin endpoint edits or deletes a posted transaction.
4. A reason is mandatory on every manual adjustment.
5. Ledger reads are audited for finance and admin roles.
