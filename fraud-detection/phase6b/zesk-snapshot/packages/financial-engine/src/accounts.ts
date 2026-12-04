export const ACCOUNTS = {
  RAZORPAY_CLEARING: "1000",
  RAZORPAYX_CLEARING: "1010",
  BRAND_FUNDING_LIABILITY: "2000",
  CAMPAIGN_UNALLOCATED: "2010",
  CAMPAIGN_RESERVED: "2020",
  CREATOR_PENDING: "2100",
  CREATOR_HELD: "2110",
  CREATOR_AVAILABLE: "2120",
  CREATOR_WITHDRAWALS_PAYABLE: "2130",
  REFUND_LIABILITY: "2200",
  TAX_WITHHOLDING: "2300",
  DEFERRED_PLATFORM_FEES: "3000",
  BRAND_FEE_REVENUE: "3010",
  CREATOR_FEE_REVENUE: "3020",
  PAYMENT_PROCESSING_EXPENSE: "4000",
  PAYOUT_EXPENSE: "4010",
  RECONCILIATION_ADJUSTMENT: "5000",
} as const;

export type AccountCode = (typeof ACCOUNTS)[keyof typeof ACCOUNTS];

export const ACCOUNT_META: Record<
  string,
  { name: string; class: "ASSET" | "LIABILITY" | "REVENUE" | "EXPENSE" | "EQUITY" }
> = {
  "1000": { name: "Razorpay clearing", class: "ASSET" },
  "1010": { name: "RazorpayX clearing", class: "ASSET" },
  "2000": { name: "Brand funding liability", class: "LIABILITY" },
  "2010": { name: "Campaign unallocated reward funds", class: "LIABILITY" },
  "2020": { name: "Campaign reserved commitments", class: "LIABILITY" },
  "2100": { name: "Creator pending earnings", class: "LIABILITY" },
  "2110": { name: "Creator held earnings", class: "LIABILITY" },
  "2120": { name: "Creator available earnings", class: "LIABILITY" },
  "2130": { name: "Creator withdrawals payable", class: "LIABILITY" },
  "2200": { name: "Refund liability", class: "LIABILITY" },
  "2300": { name: "Tax withholding payable", class: "LIABILITY" },
  "3000": { name: "Deferred platform fees", class: "REVENUE" },
  "3010": { name: "Brand platform fee revenue", class: "REVENUE" },
  "3020": { name: "Creator service fee revenue", class: "REVENUE" },
  "4000": { name: "Payment processing expense", class: "EXPENSE" },
  "4010": { name: "Payout expense", class: "EXPENSE" },
  "5000": { name: "Reconciliation adjustment", class: "EQUITY" },
};

export const SYSTEM_ACCOUNT_CODES = ["1000", "1010", "2000", "2200", "2300", "4000", "4010", "5000"];
