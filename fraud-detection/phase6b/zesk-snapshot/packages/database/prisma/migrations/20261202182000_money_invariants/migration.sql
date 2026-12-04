-- Money invariants the application already keeps, now refused by the database as well.
-- Existing rows were checked before this migration was written: none violate these.
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_budget_non_negative_check" CHECK ("rewardBudgetMinor" >= 0 AND "allocatedMinor" >= 0 AND "reservedMinor" >= 0);
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_never_over_budget_check" CHECK ("allocatedMinor" + "reservedMinor" <= "rewardBudgetMinor");
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_amount_non_negative_check" CHECK ("amountMinor" >= 0);
ALTER TABLE "reward_allocations" ADD CONSTRAINT "reward_allocations_amount_positive_check" CHECK ("amountMinor" > 0);
ALTER TABLE "earnings" ADD CONSTRAINT "earnings_amounts_non_negative_check" CHECK ("grossMinor" >= 0 AND "feeMinor" >= 0 AND "netMinor" >= 0);
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_amounts_check" CHECK ("requestedAmountMinor" > 0 AND "netMinor" >= 0 AND "feeMinor" >= 0 AND "deductionMinor" >= 0);
ALTER TABLE "submission_metric_snapshots" ADD CONSTRAINT "submission_metric_snapshots_value_non_negative_check" CHECK ("metricValue" >= 0);
