---
status: draft
verified_against: none
owner: legal
---

# Compliance Checklist

This is an engineering checklist, not legal advice. Every item must be confirmed by Indian counsel before live money.

## 1. Corporate and tax

- [ ] Legal entity registered, PAN and TAN active
- [ ] GST registration where turnover or marketplace rules require it
- [ ] GST treatment of platform fee and creator payout documented
- [ ] TDS sections and rates confirmed for creator payments (194C / 194J / 194O as applicable)
- [ ] TDS collected, deposited, and reported; Form 16A issued
- [ ] Invoices for brand fees with correct HSN/SAC
- [ ] Creator payout statements available for download

## 2. Payments and RBI

- [ ] Razorpay merchant account approved for marketplace use
- [ ] Razorpay Route or equivalent split-settlement approval
- [ ] RazorpayX account approved for creator payouts
- [ ] No third-party funds held outside the approved flow
- [ ] Escrow or nodal account treatment confirmed if funds are held
- [ ] Payout limits, cooling period, and beneficiary verification configured
- [ ] Cross-border payments excluded unless explicitly approved
- [ ] Chargeback and refund policy documented

## 3. Data protection (DPDP Act 2023)

- [ ] Notice states what personal data is collected and why
- [ ] Consent captured for optional processing, with withdrawal path
- [ ] Data minimisation review completed
- [ ] Retention schedule per data class
- [ ] Data principal rights: access, correction, erasure, grievance
- [ ] Grievance officer named and contactable
- [ ] Processor agreements with Razorpay, AWS, SES, Sentry
- [ ] Cross-border transfer position documented
- [ ] Breach notification procedure and timelines
- [ ] Payout account data encrypted and access-logged

## 4. Intermediary and content rules

- [ ] IT Rules 2021 applicability assessed
- [ ] Grievance officer and compliance officer appointed if applicable
- [ ] Monthly compliance report process
- [ ] Content takedown workflow with timestamps
- [ ] Creator content licence and warranties in the creator agreement
- [ ] Brand indemnity for briefs that infringe third-party rights
- [ ] Prohibited categories list (medical claims, financial advice, tobacco, gambling, etc.)
- [ ] Age-restricted content handling

## 5. Advertising and disclosures

- [ ] ASCI influencer disclosure requirements reflected in campaign rules
- [ ] Required hashtags such as `#Ad` or `#Collaboration` enforced by the brief
- [ ] Platform-specific disclosure settings documented
- [ ] Brand responsible for claims; CLIPX review does not constitute legal approval
- [ ] Political and election advertising excluded

## 6. Consumer protection

- [ ] Clear pricing before funding: reward budget, brand fee, taxes
- [ ] Clear payout terms before a creator joins: rate, cap, minimum views, fee, tracking window
- [ ] No dark patterns in join or withdrawal
- [ ] Support and escalation path published
- [ ] Refund policy consistent with the terms

## 7. Accessibility

- [ ] WCAG 2.2 AA target documented
- [ ] Contrast checked for every text and background pair
- [ ] Keyboard navigation for all flows
- [ ] Focus visible and logical
- [ ] Form errors programmatically associated
- [ ] Reduced-motion support
- [ ] Screen-reader pass on discover, campaign, wallet, and review

## 8. Security and records

- [ ] Written information security policy
- [ ] Access control and least privilege
- [ ] Audit logs retained for the statutory period
- [ ] Financial records retained for at least eight years
- [ ] Incident response plan and breach register
- [ ] Vendor risk review for payment and cloud providers
- [ ] Annual penetration test

## 9. Employment and contracting

- [ ] Creators treated as independent contractors, not employees
- [ ] Creator agreement covers scope, payment, taxes, IP, confidentiality, termination
- [ ] Brand agreement covers funding, review, refunds, content rights, indemnity
- [ ] No exclusivity or minimum-earnings promise unless deliberate and lawful

## 10. Current status

| Area | Status |
|---|---|
| Entity, GST, TDS | Not started; user to confirm |
| Razorpay live | Blocked; no entity/KYC |
| DPDP notices | Draft not written |
| Grievance officer | Not appointed |
| Creator and brand agreements | Not drafted |
| ASCI disclosure | Reflected in product copy, not legally reviewed |
| Accessibility | Partial; manual checks only |
| Records retention | Schema supports audit logs; policy not written |

No live money may move until every blocking item above is closed.
