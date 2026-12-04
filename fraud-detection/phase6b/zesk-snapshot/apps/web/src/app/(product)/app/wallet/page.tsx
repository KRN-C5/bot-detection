"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowDownToLine,
  ArrowUpRight,
  Banknote,
  Building2,
  CheckCircle2,
  Clock3,
  Info,
  Landmark,
  Loader2,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { parseRupeesToMinor } from "@clipx/utilities/money";
import { AppShell } from "@/components/app-shell";
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  EmptyState,
  FieldError,
  Input,
  Label,
  Select,
  Skeleton,
  StatusBadge,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import { useToast } from "@/components/providers";
import { PayoutTimeline } from "@/components/insights/payout-timeline";
import { api, ApiError, type WalletSummary } from "@/lib/api";
import { SUPPORT } from "@/lib/insights";
import { formatDate, humanize, rupees } from "@/lib/utils";
import "@/app/styles/creator-insights.css";

interface WalletTransaction {
  id: string;
  kind: string;
  referenceType: string;
  referenceId: string;
  direction: "CREDIT" | "DEBIT";
  amountMinor: string;
  signedMinor: string;
  accountCode: string;
  createdAt: string;
}

interface Withdrawal {
  id: string;
  amountMinor: string;
  netMinor: string;
  status: string;
  providerReference: string | null;
  requestedAt: string;
  completedAt: string | null;
}

interface PayoutAccount {
  id: string;
  accountHolderName: string;
  accountNumberMask: string;
  ifscMask: string;
  status: string;
  verifiedAt: string | null;
}

const accountSchema = z.object({
  accountHolderName: z.string().trim().min(2, "Enter the account holder's name."),
  accountNumber: z.string().trim().regex(/^\d{9,18}$/, "Use a 9–18 digit account number."),
  ifsc: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Use a valid IFSC, for example HDFC0001234."),
  accountType: z.enum(["SAVINGS", "CURRENT"]),
});

type AccountValues = z.infer<typeof accountSchema>;

export default function WalletPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [withdrawOpen, setWithdrawOpen] = React.useState(false);
  const [addOpen, setAddOpen] = React.useState(false);

  const wallet = useQuery({ queryKey: ["wallet"], queryFn: () => api<WalletSummary>("/wallet") });
  const transactions = useQuery({
    queryKey: ["wallet", "transactions"],
    queryFn: () => api<{ items: WalletTransaction[] }>("/wallet/transactions"),
  });
  const withdrawals = useQuery({
    queryKey: ["withdrawals"],
    queryFn: () => api<{ items: Withdrawal[] }>("/withdrawals"),
  });
  const accounts = useQuery({
    queryKey: ["payout-accounts"],
    queryFn: () => api<{ items: PayoutAccount[] }>("/payout-accounts"),
  });

  const verifiedAccounts = (accounts.data?.items ?? []).filter((account) => account.status === "VERIFIED");

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["wallet"] }),
      queryClient.invalidateQueries({ queryKey: ["withdrawals"] }),
    ]);
  };

  return (
    <AppShell
      section="creator"
      title="Wallet"
      subtitle="Available, pending, held, and processing balances — each one a projection of posted journal entries."
      actions={
        <Button variant="dark" onClick={() => setWithdrawOpen(true)}>
          <ArrowDownToLine className="h-4 w-4" /> Withdraw
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="relative overflow-hidden border-0 bg-ink p-5 text-paper sm:col-span-2">

          <div className="relative">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-paper/70">
                Available balance
              </p>
              <Badge tone="dark">INR</Badge>
            </div>
            {wallet.isLoading ? (
              <Skeleton className="mt-3 h-10 w-44 bg-white/10" />
            ) : (
              <p className="mt-2 font-display text-4xl tracking-tight">{rupees(wallet.data?.availableMinor ?? "0")}</p>
            )}
            <p className="mt-2 text-xs text-paper/70">
              Withdrawals reserve this balance before a payout is attempted.
            </p>
            <Button variant="gold" size="sm" className="mt-4" onClick={() => setWithdrawOpen(true)}>
              Withdraw to bank
            </Button>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted-2">Pending</p>
            <Clock3 className="h-4 w-4 text-gold-deep" />
          </div>
          <p className="mt-2 font-display text-2xl tracking-tight text-ink">
            {rupees(wallet.data?.pendingMinor ?? "0")}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Awaiting settlement release from the campaign payout round.
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted-2">Held</p>
            <ShieldCheck className="h-4 w-4 text-gold-deep" />
          </div>
          <p className="mt-2 font-display text-2xl tracking-tight text-ink">
            {rupees(wallet.data?.heldMinor ?? "0")}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Frozen while a fraud or compliance review is open.
          </p>
        </Card>
      </div>

      <div className="mt-4 flex flex-col gap-3 rounded-xl border border-gold/25 bg-gold-pale/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2 text-xs leading-relaxed text-gold-deep">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <span className="font-semibold">Sandbox payout mode.</span> A withdrawal posts the real
            ledger journals and completes against the sandbox adapter. No bank transfer occurs.
          </span>
        </p>
        <span className="shrink-0 rounded-full border border-gold/30 bg-paper/60 px-2.5 py-1 font-mono text-xs text-gold-deep">
          no live money
        </span>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <SmallStat label="Lifetime net" value={rupees(wallet.data?.lifetimeMinor ?? "0")} />
        <SmallStat label="This month" value={rupees(wallet.data?.thisMonthMinor ?? "0")} />
        <SmallStat
          label="Next settlement"
          value={wallet.data?.nextSettlementAt ? formatDate(wallet.data.nextSettlementAt) : "Not scheduled"}
        />
      </div>

      <div className="mt-8">
        <PayoutTimeline onWithdraw={() => setWithdrawOpen(true)} />
      </div>

      <div className="mt-8">
        <Tabs defaultValue="transactions">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <TabsList>
              <TabsTrigger value="transactions">Ledger entries</TabsTrigger>
              <TabsTrigger value="withdrawals">Withdrawals</TabsTrigger>
              <TabsTrigger value="accounts">Payout accounts</TabsTrigger>
            </TabsList>
            <p className="text-xs text-muted-2">Newest first · amounts in INR</p>
          </div>

          <TabsContent value="transactions">
            <Card className="overflow-hidden">
              {transactions.isLoading ? (
                <div className="space-y-2 p-4">
                  {[0, 1, 2, 3].map((index) => (
                    <Skeleton key={index} className="h-12 w-full" />
                  ))}
                </div>
              ) : (transactions.data?.items.length ?? 0) === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No ledger entries yet"
                    description="Earnings, holds, and withdrawals appear here as soon as they post."
                  />
                </div>
              ) : (
                <div className="divide-y divide-line-light">
                  {transactions.data?.items.map((entry) => (
                    <div key={entry.id} className="flex items-center gap-3 px-4 py-3">
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${
                          entry.direction === "CREDIT" ? "bg-success/10" : "bg-paper-3"
                        }`}
                      >
                        {entry.direction === "CREDIT" ? (
                          <ArrowDownToLine className="h-3.5 w-3.5 text-success" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5 text-muted" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-ink">{humanize(entry.kind)}</p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {humanize(entry.referenceType)} · account {entry.accountCode} ·{" "}
                          {formatDate(entry.createdAt)}
                        </p>
                      </div>
                      <p
                        className={`text-xs font-semibold tabular-nums ${
                          entry.direction === "CREDIT" ? "text-success" : "text-ink"
                        }`}
                      >
                        {entry.direction === "CREDIT" ? "+" : "−"}
                        {rupees(entry.amountMinor)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </TabsContent>

          <TabsContent value="withdrawals">
            <Card className="overflow-hidden">
              {withdrawals.isLoading ? (
                <div className="p-4">
                  <Skeleton className="h-16 w-full" />
                </div>
              ) : (withdrawals.data?.items.length ?? 0) === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No withdrawals yet"
                    description="Your first sandbox payout will show here with its provider reference."
                    action={
                      <Button variant="dark" size="sm" onClick={() => setWithdrawOpen(true)}>
                        Withdraw
                      </Button>
                    }
                  />
                </div>
              ) : (
                <div className="divide-y divide-line-light">
                  {withdrawals.data?.items.map((withdrawal) => (
                    <div key={withdrawal.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-ink">{rupees(withdrawal.amountMinor)}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          Requested {formatDate(withdrawal.requestedAt)}
                          {withdrawal.providerReference ? ` · ${withdrawal.providerReference}` : ""}
                        </p>
                      </div>
                      <StatusBadge status={withdrawal.status} />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </TabsContent>

          <TabsContent value="accounts">
            <div className="grid gap-4 lg:grid-cols-[1.3fr_0.7fr]">
              <Card className="overflow-hidden">
                {(accounts.data?.items.length ?? 0) === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      title="No payout account"
                      description="Add a bank account to request a withdrawal. Details are encrypted at rest and masked in the UI."
                      action={
                        <Button variant="dark" size="sm" onClick={() => setAddOpen(true)}>
                          <Plus className="h-3.5 w-3.5" /> Add account
                        </Button>
                      }
                    />
                  </div>
                ) : (
                  <div className="divide-y divide-line-light">
                    {accounts.data?.items.map((account) => (
                      <div key={account.id} className="flex items-center gap-3 px-4 py-4">
                        <span className="grid h-9 w-9 place-items-center rounded-lg bg-paper-2">
                          <Landmark className="h-4 w-4 text-gold-deep" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-ink">{account.accountHolderName}</p>
                          <p className="mt-0.5 text-xs text-muted">
                            {account.accountNumberMask} · {account.ifscMask}
                          </p>
                        </div>
                        <StatusBadge status={account.status} />
                      </div>
                    ))}
                  </div>
                )}
              </Card>
              <Card className="p-5">
                <p className="text-xs font-semibold text-ink">Payout safety</p>
                <ul className="mt-3 space-y-3 text-xs leading-relaxed text-muted">
                  <li className="flex gap-2">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-deep" />
                    Account numbers and IFSC codes are encrypted with AES-256-GCM before storage.
                  </li>
                  <li className="flex gap-2">
                    <Banknote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-deep" />
                    Only one withdrawal can be processing at a time.
                  </li>
                  <li className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-deep" />
                    A withdrawal reserves the available balance before the payout adapter is called.
                  </li>
                </ul>
                <Button variant="outline" size="sm" className="mt-4 w-full" onClick={() => setAddOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> Add another account
                </Button>
                <p className="mt-4 text-xs leading-relaxed text-muted">
                  A payout looks wrong?{" "}
                  <a className="font-semibold text-gold-deep underline-offset-2 hover:underline" href={SUPPORT.contactHref}>
                    {SUPPORT.contactLabel}
                  </a>
                  .
                </p>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <WithdrawDialog
        open={withdrawOpen}
        onOpenChange={setWithdrawOpen}
        availableMinor={wallet.data?.availableMinor ?? "0"}
        accounts={verifiedAccounts}
        onAddAccount={() => {
          setWithdrawOpen(false);
          setAddOpen(true);
        }}
        onSuccess={async () => {
          setWithdrawOpen(false);
          await invalidate();
          toast({
            title: "Sandbox payout complete",
            description: "The ledger is updated. No real money moved.",
            tone: "success",
          });
        }}
        onError={(message) => toast({ title: "Withdrawal failed", description: message, tone: "error" })}
      />

      <AddAccountDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onSuccess={async () => {
          setAddOpen(false);
          await queryClient.invalidateQueries({ queryKey: ["payout-accounts"] });
          toast({ title: "Payout account saved", description: "It is verified in sandbox mode.", tone: "success" });
        }}
      />
    </AppShell>
  );
}

function SmallStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line-light bg-paper p-4">
      <p className="text-xs font-semibold text-muted-2">{label}</p>
      <p className="mt-1.5 text-sm font-semibold text-ink">{value}</p>
    </div>
  );
}

function WithdrawDialog({
  open,
  onOpenChange,
  availableMinor,
  accounts,
  onAddAccount,
  onSuccess,
  onError,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  availableMinor: string;
  accounts: PayoutAccount[];
  onAddAccount: () => void;
  onSuccess: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [amount, setAmount] = React.useState("");
  const [accountId, setAccountId] = React.useState(accounts[0]?.id ?? "");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (accounts.length > 0 && !accounts.some((account) => account.id === accountId)) {
      setAccountId(accounts[0]?.id ?? "");
    }
  }, [accounts, accountId]);

  const withdraw = useMutation({
    mutationFn: async () => {
      let minor: bigint;
      try {
        minor = parseRupeesToMinor(amount);
      } catch {
        throw new ApiError("VALIDATION_FAILED", "Enter a valid rupee amount.", 400);
      }
      if (minor < 10_000n) throw new ApiError("VALIDATION_FAILED", "The minimum withdrawal is ₹100.", 400);
      if (minor > BigInt(availableMinor)) {
        throw new ApiError("INSUFFICIENT_AVAILABLE_BALANCE", "That is more than your available balance.", 400);
      }
      return api<{ withdrawal: { id: string; status: string } }>("/withdrawals", {
        method: "POST",
        headers: { "Idempotency-Key": `web-withdrawal-${crypto.randomUUID()}` },
        body: JSON.stringify({ amountMinor: minor.toString(), payoutAccountId: accountId }),
      });
    },
    onSuccess: async () => {
      setAmount("");
      await onSuccess();
    },
    onError: (mutationError) => {
      const message = mutationError instanceof ApiError ? mutationError.message : "Try again.";
      setError(message);
      onError(message);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Withdraw to bank</DialogTitle>
        <DialogDescription>
          Available balance <span className="font-semibold text-ink">{rupees(availableMinor)}</span>.
          Sandbox payout — no real money moves.
        </DialogDescription>

        {accounts.length === 0 ? (
          <div className="mt-5 rounded-xl border border-line-light bg-paper-2 p-4">
            <p className="text-xs font-semibold text-ink">Add a payout account first</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Withdrawals need a verified bank account. In sandbox mode, accounts are verified
              immediately.
            </p>
            <Button variant="dark" size="sm" className="mt-3" onClick={onAddAccount}>
              <Plus className="h-3.5 w-3.5" /> Add payout account
            </Button>
          </div>
        ) : (
          <form
            className="mt-5 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              setError(null);
              withdraw.mutate();
            }}
          >
            <div>
              <Label htmlFor="withdraw-amount">Amount (₹)</Label>
              <Input
                id="withdraw-amount"
                inputMode="decimal"
                placeholder="1,000"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
              <div className="mt-1.5 flex gap-2">
                {["100", "500", "1000"].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmount(preset)}
                    className="rounded-full border border-line-light px-2.5 py-0.5 text-xs font-semibold text-muted transition hover:border-gold hover:text-ink"
                  >
                    ₹{preset}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setAmount((Number(availableMinor) / 100).toFixed(2))}
                  className="ml-auto text-xs font-semibold text-gold-deep"
                >
                  Withdraw all
                </button>
              </div>
            </div>
            <div>
              <Label htmlFor="withdraw-account">Payout account</Label>
              <Select
                id="withdraw-account"
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
              >
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.accountNumberMask} · {account.ifscMask}
                  </option>
                ))}
              </Select>
            </div>
            {error ? <p className="text-xs text-danger">{error}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="gold" disabled={withdraw.isPending}>
                {withdraw.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />}
                Confirm sandbox payout
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AddAccountDialog({
  open,
  onOpenChange,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => Promise<void>;
}) {
  const [serverError, setServerError] = React.useState<string | null>(null);
  const form = useForm<AccountValues>({
    resolver: zodResolver(accountSchema),
    defaultValues: { accountHolderName: "", accountNumber: "", ifsc: "", accountType: "SAVINGS" },
  });

  const create = useMutation({
    mutationFn: (values: AccountValues) =>
      api<{ account: { id: string } }>("/payout-accounts", {
        method: "POST",
        body: JSON.stringify(values),
      }),
    onSuccess: async () => {
      form.reset();
      setServerError(null);
      await onSuccess();
    },
    onError: (error) => {
      setServerError(error instanceof ApiError ? error.message : "Could not save the account.");
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Add a payout account</DialogTitle>
        <DialogDescription>
          Details are encrypted at rest. The UI only ever shows a masked account number.
        </DialogDescription>
        <form
          className="mt-5 space-y-4"
          onSubmit={form.handleSubmit((values) => {
            setServerError(null);
            create.mutate(values);
          })}
        >
          <div>
            <Label htmlFor="account-name">Account holder name</Label>
            <Input id="account-name" {...form.register("accountHolderName")} />
            <FieldError message={form.formState.errors.accountHolderName?.message} />
          </div>
          <div>
            <Label htmlFor="account-number">Account number</Label>
            <Input id="account-number" inputMode="numeric" {...form.register("accountNumber")} />
            <FieldError message={form.formState.errors.accountNumber?.message} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="ifsc">IFSC</Label>
              <Input id="ifsc" placeholder="HDFC0001234" {...form.register("ifsc")} />
              <FieldError message={form.formState.errors.ifsc?.message} />
            </div>
            <div>
              <Label htmlFor="account-type">Account type</Label>
              <Select id="account-type" {...form.register("accountType")}>
                <option value="SAVINGS">Savings</option>
                <option value="CURRENT">Current</option>
              </Select>
            </div>
          </div>
          {serverError ? <p className="text-xs text-danger">{serverError}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="gold" disabled={create.isPending}>
              {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Building2 className="h-4 w-4" />}
              Save account
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
