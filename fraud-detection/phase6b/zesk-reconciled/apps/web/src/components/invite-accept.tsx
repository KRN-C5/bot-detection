"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2, ShieldCheck } from "lucide-react";
import { Logo } from "./logo";
import { useAuth } from "./providers";
import { Button, Input, Label } from "./primitives";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/utils";

interface Preview {
  email: string;
  roleName: string;
  invitedBy: string;
  expiresAt: string;
  hasAccount: boolean;
}

/** Accepting a team invitation. The token in the link is the only credential and is used once. */
export function InviteAccept({ token }: { token: string }) {
  const router = useRouter();
  const { refresh } = useAuth();
  const preview = useQuery({ queryKey: ["invite", token], queryFn: () => api<Preview>(`/team-invitations/${encodeURIComponent(token)}`), retry: false });
  const [name, setName] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const data = preview.data;
  const ready = password.length >= 10 && (data?.hasAccount || name.trim().length >= 2);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/team-invitations/${encodeURIComponent(token)}/accept`, {
        method: "POST",
        body: JSON.stringify({ password, ...(data?.hasAccount ? {} : { displayName: name.trim() }) }),
      });
      await refresh();
      router.replace("/admin");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "That did not go through. Try again.");
      setBusy(false);
    }
  };

  return (
    <main className="invite">
      <Logo href="/" />
      <div className="os-panel invite-card">
        {preview.isLoading ? (
          <div className="grid gap-3" aria-busy="true">
            <div className="skeleton h-6 w-40 rounded" />
            <div className="skeleton h-4 w-56 rounded" />
            <div className="skeleton h-10 rounded-lg" />
          </div>
        ) : !data ? (
          <div className="grid gap-2 text-center">
            <h1 className="wiz-title">This invitation is not valid</h1>
            <p className="text-[0.8125rem] text-muted">It may have expired, been used already, or been revoked. Ask whoever invited you for a new link.</p>
            <Button asChild variant="outline" size="sm" className="mx-auto mt-2">
              <Link href="/">Go to Zesk</Link>
            </Button>
          </div>
        ) : (
          <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
            <span className="invite-badge">
              <ShieldCheck size={18} aria-hidden />
            </span>
            <h1 className="wiz-title">Join the Zesk team</h1>
            <p className="text-[0.8125rem] text-muted">
              {data.invitedBy} invited <b className="text-ink">{data.email}</b> as <b className="text-ink">{data.roleName}</b>. Valid until {formatDate(data.expiresAt)}.
            </p>
            {data.hasAccount ? null : (
              <div>
                <Label htmlFor="invite-name">Your name</Label>
                <Input id="invite-name" autoComplete="name" autoFocus value={name} onChange={(event) => setName(event.target.value)} />
              </div>
            )}
            <div>
              <Label htmlFor="invite-password">{data.hasAccount ? "Your Zesk password" : "Create a password"}</Label>
              <Input id="invite-password" type="password" autoComplete={data.hasAccount ? "current-password" : "new-password"} minLength={10} value={password} onChange={(event) => setPassword(event.target.value)} aria-describedby="invite-password-help" />
              <p id="invite-password-help" className="wiz-help">
                {data.hasAccount ? "You already have an account with this email. Confirm it is you." : "At least 10 characters."}
              </p>
            </div>
            {error ? (
              <p role="alert" className="wiz-error">
                {error}
              </p>
            ) : null}
            <Button type="submit" variant="primary" disabled={busy || !ready}>
              {busy ? <Loader2 aria-hidden className="animate-spin" /> : null}
              Accept and continue
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
