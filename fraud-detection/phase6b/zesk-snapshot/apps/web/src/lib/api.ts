import type { NextAction, Participation, PublicCampaign, SessionUser } from "@clipx/contracts";
import { getCookie } from "./utils";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "";

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error?: { code: string; message: string; details?: unknown };
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const isJsonBody = init.body !== undefined && !(init.body instanceof FormData);
  if (isJsonBody && !headers.has("content-type")) headers.set("content-type", "application/json");

  const csrf = getCookie("clipx_csrf");
  if (csrf && init.method && !["GET", "HEAD"].includes(init.method.toUpperCase())) {
    headers.set("x-csrf-token", csrf);
  }

  const response = await fetch(`${BASE}/api/v1${path}`, {
    ...init,
    headers,
    credentials: "include",
    cache: "no-store",
  });

  let payload: ApiEnvelope<T> | null = null;
  try {
    payload = (await response.json()) as ApiEnvelope<T>;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || payload.success === false) {
    const error = payload?.error;
    throw new ApiError(
      error?.code ?? "NETWORK_ERROR",
      error?.message ?? "The request could not be completed. Try again.",
      response.status,
      error?.details,
    );
  }

  return payload.data;
}

export interface AuthPayload {
  user: SessionUser;
  csrfToken?: string;
}

export interface CampaignList {
  items: PublicCampaign[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface WalletSummary {
  availableMinor: string;
  pendingMinor: string;
  heldMinor: string;
  processingMinor: string;
  lifetimeMinor: string;
  thisMonthMinor: string;
  nextSettlementAt: string | null;
  currency: string;
  earnings: Array<{
    id: string;
    status: string;
    netMinor: string;
    campaignId: string;
    createdAt: string;
  }>;
}

export interface SubmissionSummary {
  id: string;
  campaignId: string;
  platform: string;
  url: string;
  reviewStatus: string;
  verificationStatus: string;
  verificationSource: string;
  submittedAt: string;
  publishedAt: string | null;
  version: number;
  campaign?: { id: string; title: string; slug: string; brand: string; isDemo: boolean; rewardModel?: string };
  latestViews?: string | null;
  evidence?: { observedAt: string; source: string; provider: string; url: string | null } | null;
  decision?: { decision: string; reasonCode: string | null; note: string | null; createdAt: string } | null;
  fromDraft?: boolean;
}

export interface SampleClip {
  id: string;
  platform: string;
  url: string;
  posterUrl: string | null;
  verifiedViews: string | null;
  observedAt: string | null;
  creator: string;
}

export interface CampaignDetail {
  campaign: PublicCampaign;
  membership: { id: string; status: string; joinedAt: string; ruleVersionId: string } | null;
  application: { id: string; status: string; createdAt: string; decidedAt: string | null } | null;
  participation: Participation;
  latestSubmission: (SubmissionSummary & { canonicalUrl: string }) | null;
  drafts: Array<{ id: string; status: string; title: string; updatedAt: string }>;
  sampleClips: SampleClip[];
  viewer: SessionUser | null;
}

export interface MyCampaignItem {
  campaign: PublicCampaign;
  participation: Participation;
  joinedAt: string | null;
  appliedAt: string | null;
  submissions: Partial<Record<string, number>>;
  submissionTotal: number;
  drafts: Partial<Record<string, number>>;
  bestVerifiedViews: string | null;
  minimumEligibleViews: number;
  qualificationPercent: number;
  nextAction: NextAction;
}

export interface MyCampaigns {
  items: MyCampaignItem[];
  setup: {
    account: boolean;
    social: boolean;
    socialConnectAvailable: boolean;
    joined: boolean;
    submitted: boolean;
  };
}

export interface Recommendations {
  basis: "profile" | "newest";
  inputs: { specialties: string[]; platforms: string[] };
  items: PublicCampaign[];
}

export interface DraftItem {
  id: string;
  title: string;
  status: string;
  version: number;
  currentRevision: number;
  createdAt: string;
  updatedAt: string;
  campaign: { id: string; slug: string; title: string; brand: string; isDemo: boolean; ruleVersionId: string | null };
  revisions: Array<{ id: string; revisionNumber: number; mediaUrl: string; notes: string | null; createdAt: string }>;
  reviews: Array<{ id: string; revisionNumber: number; decision: string; note: string | null; createdAt: string }>;
  submission: SubmissionSummary | null;
  creator?: string;
}

export interface DraftList {
  items: DraftItem[];
  draftCampaigns: Array<{ id: string; slug: string; title: string; brand: string; contentRequirements: string[] }>;
}
