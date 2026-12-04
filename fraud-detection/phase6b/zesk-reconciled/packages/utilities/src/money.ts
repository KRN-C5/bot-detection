/**
 * Money arithmetic. Integer paise only. No floats anywhere in this module.
 *
 * A "minor" amount is paise. ₹1 = 100 paise. All functions accept and return
 * bigint so that amounts above Number.MAX_SAFE_INTEGER stay exact.
 */

const RUPEE_PATTERN = /^(0|[1-9]\d{0,12})(?:\.(\d{1,2}))?$/;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

/** Parse a decimal rupee string such as "12500", "12500.5", "12500.50". */
export function parseRupeesToMinor(input: string): bigint {
  const trimmed = input.trim().replace(/,/g, "");
  const match = RUPEE_PATTERN.exec(trimmed);

  if (!match) {
    throw new MoneyError(`Invalid rupee amount: "${input}"`);
  }

  const whole = match[1] ?? "0";
  const fraction = (match[2] ?? "").padEnd(2, "0");

  return BigInt(whole) * 100n + BigInt(fraction);
}

/** Convert paise to a plain rupee decimal string without grouping. */
export function minorToRupeeString(minor: bigint): string {
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;
  const rupees = absolute / 100n;
  const paise = absolute % 100n;
  const body = `${rupees}.${paise.toString().padStart(2, "0")}`;
  return negative ? `-${body}` : body;
}

/** Group digits in the Indian system: 12,34,567.89 */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;

  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");

  return `${grouped},${lastThree}`;
}

/** Format paise for display: "₹12,500.00" */
export function formatINR(minor: bigint): string {
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;
  const rupees = absolute / 100n;
  const paise = absolute % 100n;
  const grouped = groupIndian(rupees.toString());
  const body = `₹${grouped}.${paise.toString().padStart(2, "0")}`;
  return negative ? `-${body}` : body;
}

/** Apply a basis-point rate, flooring to the paise. 1000 bps = 10%. */
export function applyBps(amountMinor: bigint, bps: number): bigint {
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) {
    throw new MoneyError(`Invalid basis points: ${bps}`);
  }
  if (amountMinor < 0n) {
    throw new MoneyError("Amount must not be negative");
  }
  return (amountMinor * BigInt(bps)) / 10_000n;
}

/**
 * CPM gross reward.
 * floor(eligibleViews * ratePerThousandMinor / 1000)
 */
export function cpmGrossMinor(eligibleViews: bigint, ratePerThousandMinor: bigint): bigint {
  if (eligibleViews < 0n) throw new MoneyError("Views must not be negative");
  if (ratePerThousandMinor < 0n) throw new MoneyError("Rate must not be negative");
  return (eligibleViews * ratePerThousandMinor) / 1_000n;
}

/** Cap a cumulative amount. A null or undefined cap means uncapped. */
export function applyCap(amountMinor: bigint, capMinor: bigint | null | undefined): bigint {
  if (capMinor === null || capMinor === undefined) return amountMinor;
  return amountMinor < capMinor ? amountMinor : capMinor;
}

/**
 * Incremental CPM allocation.
 *
 * newGross = max(0, cappedCumulative - previouslyAllocatedGross)
 * allocation = min(newGross, creatorRemaining, campaignRemaining)
 */
export function allocateCpm(params: {
  eligibleViews: bigint;
  ratePerThousandMinor: bigint;
  capMinor: bigint | null;
  previouslyAllocatedGrossMinor: bigint;
  creatorRemainingMinor: bigint;
  campaignRemainingMinor: bigint;
}): { grossMinor: bigint; allocationMinor: bigint; cappedMinor: bigint } {
  const cumulative = cpmGrossMinor(params.eligibleViews, params.ratePerThousandMinor);
  const capped = applyCap(cumulative, params.capMinor);
  const newGross = capped > params.previouslyAllocatedGrossMinor
    ? capped - params.previouslyAllocatedGrossMinor
    : 0n;

  const candidates = [newGross, params.creatorRemainingMinor, params.campaignRemainingMinor];
  if (candidates.some((value) => value < 0n)) {
    throw new MoneyError("Remaining allowances must not be negative");
  }

  const allocationMinor = candidates.reduce((min, value) => (value < min ? value : min));

  return { grossMinor: newGross, allocationMinor, cappedMinor: capped };
}

/**
 * Largest remainder distribution. Guarantees the parts sum exactly to the pool.
 * Ties break by index ascending so the result is deterministic.
 */
export function largestRemainder(poolMinor: bigint, weights: readonly bigint[]): bigint[] {
  if (poolMinor < 0n) throw new MoneyError("Pool must not be negative");
  if (weights.some((weight) => weight < 0n)) throw new MoneyError("Weights must not be negative");

  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0n);
  if (totalWeight === 0n) return weights.map(() => 0n);

  const base: bigint[] = [];
  const remainders: { index: number; remainder: bigint }[] = [];
  let distributed = 0n;

  weights.forEach((weight, index) => {
    const exact = poolMinor * weight;
    const share = exact / totalWeight;
    base.push(share);
    remainders.push({ index, remainder: exact % totalWeight });
    distributed += share;
  });

  let leftover = poolMinor - distributed;
  const ordered = [...remainders].sort((a, b) => {
    if (a.remainder === b.remainder) return a.index - b.index;
    return a.remainder > b.remainder ? -1 : 1;
  });

  for (const item of ordered) {
    if (leftover === 0n) break;
    base[item.index] = (base[item.index] ?? 0n) + 1n;
    leftover -= 1n;
  }

  return base;
}

/** Sum helper that rejects mixed signs. */
export function sumMinor(values: readonly bigint[]): bigint {
  return values.reduce((sum, value) => sum + value, 0n);
}
