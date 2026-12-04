"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import { GoogleButton, GoogleMark } from "@/components/google-sign-in";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/dialog";
import { useToast } from "@/components/providers";
import { Button, FieldError, Input, Label } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/utils";

interface Methods {
  password: { set: boolean };
  google: { email: string; displayName: string | null; avatarUrl: string | null; linkedAt: string; lastLoginAt: string | null } | null;
  googleAvailable: boolean;
}

type Open = null | "link" | "unlink" | "password";

const PASSWORD_RULE = "At least 10 characters, with a lowercase letter, an uppercase letter and a number.";

function strongEnough(value: string): boolean {
  return value.length >= 10 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value);
}

/**
 * How this account signs in. Changing it asks the person to prove who they are again,
 * and the last remaining method can never be removed.
 */
export function SignInMethods() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const methods = useQuery({ queryKey: ["auth", "methods"], queryFn: () => api<Methods>("/auth/methods") });
  const [open, setOpen] = React.useState<Open>(null);
  const [password, setPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  // The dialogs have no trigger element of their own, so focus is handed back by hand.
  const opener = React.useRef<HTMLElement | null>(null);

  const show = (which: Exclude<Open, null>) => (event: React.MouseEvent<HTMLElement>) => {
    opener.current = event.currentTarget;
    setOpen(which);
  };
  const returnFocus = (event: Event) => {
    event.preventDefault();
    opener.current?.focus();
  };

  const close = () => {
    setOpen(null);
    setPassword("");
    setNewPassword("");
    setError(null);
    setBusy(false);
  };

  const run = async (request: () => Promise<unknown>, done: string) => {
    setError(null);
    setBusy(true);
    try {
      await request();
      await queryClient.invalidateQueries({ queryKey: ["auth", "methods"] });
      toast({ title: done, tone: "success" });
      close();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "That did not work. Try again.");
      setBusy(false);
      setAttempt((value) => value + 1);
    }
  };

  const data = methods.data;
  const hasPassword = data?.password.set ?? false;
  const google = data?.google ?? null;
  const newPasswordOk = strongEnough(newPassword);

  return (
    <section className="ci-section" id="profile-signin" aria-labelledby="profile-signin-title" aria-busy={methods.isFetching}>
      <h2 id="profile-signin-title">Sign-in methods</h2>
      <p className="ci-section-lead">How you get into Zesk. Linking Google does not connect a YouTube channel.</p>

      {methods.isLoading ? (
        <p className="ci-checking" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking your sign-in methods…
        </p>
      ) : methods.isError || !data ? (
        <p className="ci-section-lead" role="alert">
          Your sign-in methods could not be loaded.{" "}
          <button type="button" className="underline" onClick={() => void methods.refetch()}>
            Try again
          </button>
        </p>
      ) : (
        <div>
          <div className="signin-method">
            <span className="signin-method-mark" aria-hidden>
              <KeyRound size={16} />
            </span>
            <div className="signin-method-text">
              <strong>Password</strong>
              <span>{hasPassword ? "Set" : "Not set. You sign in with Google."}</span>
            </div>
            <Button variant="outline" onClick={show("password")}>
              <KeyRound size={16} aria-hidden /> {hasPassword ? "Change password" : "Set a password"}
            </Button>
          </div>

          <div className="signin-method">
            <span className="signin-method-mark" aria-hidden>
              <GoogleMark />
            </span>
            <div className="signin-method-text">
              <strong>Google</strong>
              <span>
                {google
                  ? `${google.email} · Linked ${formatDate(google.linkedAt)}`
                  : data.googleAvailable
                    ? "Not linked"
                    : "Not available in this environment"}
              </span>
            </div>
            {google ? (
              <>
                <span className="ci-state" data-tone="green">
                  <CheckCircle2 size={13} aria-hidden /> Linked
                </span>
                <Button
                  variant="outline"
                  onClick={show("unlink")}
                  disabled={!hasPassword}
                  title={hasPassword ? undefined : "Set a password first"}
                >
                  Disconnect
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={show("link")} disabled={!data.googleAvailable || !hasPassword}>
                Link Google
              </Button>
            )}
          </div>
          {google && !hasPassword ? (
            <p className="ci-help">Google is your only way to sign in. Set a password before disconnecting it.</p>
          ) : null}
        </div>
      )}

      <Dialog open={open === "link"} onOpenChange={(next) => (next ? null : close())}>
        <DialogContent onCloseAutoFocus={returnFocus}>
          <DialogTitle>Link a Google account</DialogTitle>
          <DialogDescription>
            Confirm your password, then choose the Google account. After this you can sign in with either.
          </DialogDescription>
          <div className="signin-dialog">
            <div>
              <Label htmlFor="link-password">Current password</Label>
              <Input
                id="link-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            {password.length > 0 ? (
              <GoogleButton
                purpose="LINK"
                attempt={attempt}
                busy={busy}
                onCredential={(credential) =>
                  void run(
                    () => api("/auth/google/link", { method: "POST", body: JSON.stringify({ credential, password }) }),
                    "Google account linked",
                  )
                }
              />
            ) : (
              <p className="ci-help">Enter your password to continue.</p>
            )}
            {error ? <FieldError message={error} /> : null}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={open === "unlink"} onOpenChange={(next) => (next ? null : close())}>
        <DialogContent onCloseAutoFocus={returnFocus}>
          <DialogTitle>Disconnect Google</DialogTitle>
          <DialogDescription>
            You will sign in with your email and password only. Your account, campaigns and earnings are not affected.
          </DialogDescription>
          <form
            className="signin-dialog"
            onSubmit={(event) => {
              event.preventDefault();
              void run(
                () => api("/auth/google/link", { method: "DELETE", body: JSON.stringify({ password }) }),
                "Google disconnected",
              );
            }}
          >
            <div>
              <Label htmlFor="unlink-password">Current password</Label>
              <Input
                id="unlink-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            {error ? <FieldError message={error} /> : null}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" disabled={busy || password.length === 0}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                Disconnect Google
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={open === "password"} onOpenChange={(next) => (next ? null : close())}>
        <DialogContent onCloseAutoFocus={returnFocus}>
          <DialogTitle>{hasPassword ? "Change password" : "Set a password"}</DialogTitle>
          <DialogDescription>
            {hasPassword
              ? "Other devices are signed out when the password changes."
              : "Choose a password, then confirm with your linked Google account."}
          </DialogDescription>
          <form
            className="signin-dialog"
            onSubmit={(event) => {
              event.preventDefault();
              if (!hasPassword || !newPasswordOk) return;
              void run(
                () => api("/auth/password", { method: "POST", body: JSON.stringify({ newPassword, currentPassword: password }) }),
                "Password changed",
              );
            }}
          >
            {hasPassword ? (
              <div>
                <Label htmlFor="current-password">Current password</Label>
                <Input
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
            ) : null}
            <div>
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                aria-describedby="new-password-rule"
                onChange={(event) => setNewPassword(event.target.value)}
              />
              <p id="new-password-rule" className="ci-help">
                {PASSWORD_RULE}
              </p>
            </div>
            {!hasPassword && newPasswordOk ? (
              <GoogleButton
                purpose="REAUTH"
                attempt={attempt}
                busy={busy}
                onCredential={(credential) =>
                  void run(
                    () => api("/auth/password", { method: "POST", body: JSON.stringify({ newPassword, credential }) }),
                    "Password set",
                  )
                }
              />
            ) : null}
            {error ? <FieldError message={error} /> : null}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={close}>
                Cancel
              </Button>
              {hasPassword ? (
                <Button type="submit" variant="gold" disabled={busy || password.length === 0 || !newPasswordOk}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                  Change password
                </Button>
              ) : null}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
