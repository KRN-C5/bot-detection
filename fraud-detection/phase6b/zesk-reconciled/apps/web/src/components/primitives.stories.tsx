import type { Meta, StoryObj } from "@storybook/react";
import {
  ArrowRight,
  BadgeCheck,
  Loader2,
  Plus,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  DemoTag,
  EmptyState,
  FieldError,
  Input,
  Label,
  Money,
  Progress,
  Skeleton,
  StatusBadge,
} from "@/components/ui";

import { FoundationGallery } from "../app/dev/components/samples";

const meta = {
  title: "Foundations/Primitives",
  parameters: { layout: "padded" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Buttons: Story = {
  render: () => (
    <div className="flex max-w-3xl flex-wrap items-center gap-3">
      <Button variant="gold">Join campaign</Button>
      <Button variant="dark">Withdraw</Button>
      <Button variant="outline">Review queue</Button>
      <Button variant="ghost">Preview</Button>
      <Button variant="danger">Reject</Button>
      <Button variant="gold" disabled>
        <Loader2 className="h-4 w-4 animate-spin" /> Working
      </Button>
      <Button variant="dark">
        Continue <ArrowRight className="h-4 w-4" />
      </Button>
      <Button variant="outline" size="sm">
        <Plus className="h-3.5 w-3.5" /> Add account
      </Button>
    </div>
  ),
};

export const Badges: Story = {
  render: () => (
    <div className="flex max-w-2xl flex-wrap items-center gap-2">
      <Badge tone="gold">Retainer</Badge>
      <Badge tone="blue">CPM</Badge>
      <Badge tone="green">Fixed post</Badge>
      <Badge tone="purple">Pool</Badge>
      <Badge tone="amber">Pending</Badge>
      <Badge tone="red">Rejected</Badge>
      <Badge tone="neutral">Draft</Badge>
      <DemoTag />
    </div>
  ),
};

export const SubmissionStates: Story = {
  render: () => (
    <div className="flex max-w-2xl flex-wrap items-center gap-2">
      <StatusBadge status="VERIFICATION_REQUIRED" />
      <StatusBadge status="PENDING_REVIEW" />
      <StatusBadge status="APPROVED" />
      <StatusBadge status="REJECTED" />
      <StatusBadge status="ACTIVE" />
      <StatusBadge status="CLOSED" />
      <StatusBadge status="SUCCEEDED" />
      <StatusBadge status="FAILED" />
    </div>
  ),
};

export const MoneyScale: Story = {
  render: () => (
    <div className="flex flex-col gap-2">
      <Money minor="0" />
      <Money minor="99" />
      <Money minor="100" />
      <Money minor="178125" />
      <Money minor="938125" />
      <Money minor="10000000" />
    </div>
  ),
};

export const ProgressAndSkeleton: Story = {
  render: () => (
    <div className="w-80 space-y-5">
      <div>
        <p className="mb-2 text-xs text-muted">0% allocated</p>
        <Progress value={0} />
      </div>
      <div>
        <p className="mb-2 text-xs text-muted">42% allocated</p>
        <Progress value={42} />
      </div>
      <div>
        <p className="mb-2 text-xs text-muted">100% allocated</p>
        <Progress value={100} />
      </div>
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-4 w-2/3" />
    </div>
  ),
};

export const FormField: Story = {
  render: () => (
    <div className="w-80 space-y-4">
      <div>
        <Label htmlFor="story-email">Email</Label>
        <Input id="story-email" placeholder="you@example.com" />
      </div>
      <div>
        <Label htmlFor="story-error">Rate per 1,000 views</Label>
        <Input id="story-error" aria-invalid defaultValue="-10" />
        <FieldError message="Enter a rate above zero." />
      </div>
    </div>
  ),
};

export const Cards: Story = {
  render: () => (
    <div className="grid w-[42rem] gap-4 sm:grid-cols-2">
      <Card className="p-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-2">
          Available balance
        </p>
        <p className="mt-2 font-display text-3xl tracking-tight text-ink">₹8,381.25</p>
        <p className="mt-1 text-[11px] leading-relaxed text-muted">
          Withdrawals reserve this balance before a payout is attempted.
        </p>
      </Card>
      <Card className="p-5">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <ShieldCheck className="h-4 w-4 text-gold-deep" /> Sandbox payout
        </p>
        <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
          The ledger posts real journals. No bank transfer occurs.
        </p>
        <Button variant="outline" size="sm" className="mt-4">
          <Wallet className="h-3.5 w-3.5" /> Open wallet
        </Button>
      </Card>
    </div>
  ),
};

export const Empty: Story = {
  render: () => (
    <div className="w-[34rem]">
      <EmptyState
        title="No submissions yet"
        description="Join a campaign, publish your clip, then submit the post URL."
        action={
          <Button variant="dark" size="sm">
            <BadgeCheck className="h-3.5 w-3.5" /> Find a campaign
          </Button>
        }
      />
    </div>
  ),
};

export const InteractiveGallery: Story = { render: () => <FoundationGallery /> };
