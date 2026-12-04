"use client";

import { ThemeSwitch } from "./theme-switch";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  Loader2,
  Sparkles,
} from "lucide-react";
import { useAuth, useToast } from "@/components/providers";
import { Button, FieldError, Input, Label } from "@/components/ui";
import { Logo } from "@/components/logo";
import { GoogleButton, useAuthConfig } from "@/components/google-sign-in";
import { api, ApiError, type AuthPayload } from "@/lib/api";
import type { SessionUser } from "@clipx/contracts";
import { cn } from "@/lib/utils";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

const registerSchema = z
  .object({
    displayName: z.string().trim().min(2, "Tell us your name.").max(60),
    email: z.string().trim().email("Enter a valid email address."),
    password: z
      .string()
      .min(10, "Use at least 10 characters.")
      .regex(/[a-z]/, "Add a lowercase letter.")
      .regex(/[A-Z]/, "Add an uppercase letter.")
      .regex(/\d/, "Add a number."),
    role: z.enum(["CREATOR", "BRAND"]),
    organizationName: z.string().trim().max(80).optional(),
  })
  .refine((value) => value.role !== "BRAND" || (value.organizationName?.length ?? 0) >= 2, {
    path: ["organizationName"],
    message: "Add your brand or company name.",
  });

type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerSchema>;

function safeNext(value: string | null): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  return value;
}

/** Where a signed-in account belongs. Read from the session the server returned, never chosen by the page. */
function homeFor(user: SessionUser): string {
  if (user.isAdmin) return "/admin";
  if (user.activeWorkspace?.type === "BRAND") return "/brand";
  return "/discover";
}

interface GoogleProfile {
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
}

type GoogleResult =
  | ({ status: "SIGNED_IN" } & AuthPayload)
  | { status: "ONBOARDING_REQUIRED"; profile: GoogleProfile };

function Divider() {
  return (
    <div className="auth-divider" role="separator">
      or
    </div>
  );
}

export function AuthFallback() {
  return (
    <div className="grid min-h-screen place-items-center" role="status">
      <span className="sr-only">Loading</span>
      <span className="h-8 w-8 animate-spin rounded-full border-2 border-gold border-r-transparent" aria-hidden />
    </div>
  );
}

/**
 * Sign-in and sign-up share one frame: a brand panel that carries the Zesk red
 * across from the landing page, and a neutral form that already looks like the
 * product the visitor is about to enter.
 */
export function AuthShell({ mode }: { mode: "login" | "register" }) {
  return (
    <div className="auth">
      <aside className="auth-brand">
        <Logo tone="cream" />
        <p>Anyone can create. Anyone can earn.</p>
        <small>Sandbox pilot. No real money moves.</small>
      </aside>
      <main className="auth-main">
        <div className="auth-main-top">
          <span>
            {mode === "login" ? "New to Zesk?" : "Already have an account?"}{" "}
            <Link href={mode === "login" ? "/register" : "/login"}>
              {mode === "login" ? "Create an account" : "Sign in"}
            </Link>
          </span>
          <ThemeSwitch />
        </div>
        <div className="auth-form">
          <h1>{mode === "login" ? "Sign in" : "Create your account"}</h1>
          <p className="auth-lead">
            {mode === "login"
              ? "Continue with Google or use your email and password."
              : "Creators earn from campaigns. Brands fund campaigns and review the work."}
          </p>

          {mode === "login" ? <LoginForm /> : <RegisterForm />}

          <p className="mt-8 text-xs leading-relaxed text-muted-2">
            By continuing you agree to Zesk&apos;s pilot terms. This deployment moves sandbox money
            only. Demo data is labelled throughout.
          </p>
        </div>
      </main>
    </div>
  );
}
function LoginForm() {
  const { login, adopt, user, loading } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const config = useAuthConfig();
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [googleError, setGoogleError] = React.useState<{ message: string; register: boolean } | null>(null);
  const [googleBusy, setGoogleBusy] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const next = safeNext(searchParams.get("next"));

  React.useEffect(() => {
    if (!loading && user) router.replace(next ?? homeFor(user));
  }, [loading, user, router, next]);

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    setGoogleError(null);
    try {
      const signedIn = await login(values.email, values.password);
      toast({ title: `Welcome back, ${signedIn.displayName.split(" ")[0]}`, tone: "success" });
      router.replace(next ?? homeFor(signedIn));
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : "Could not sign in. Try again.");
    }
  });

  const onGoogle = async (credential: string) => {
    setGoogleError(null);
    setServerError(null);
    setGoogleBusy(true);
    try {
      const result = await api<GoogleResult>("/auth/google", {
        method: "POST",
        body: JSON.stringify({ credential, intent: "SIGN_IN" }),
      });
      if (result.status === "SIGNED_IN") {
        adopt(result.user);
        toast({ title: `Welcome back, ${result.user.displayName.split(" ")[0]}`, tone: "success" });
        router.replace(next ?? homeFor(result.user));
        return;
      }
      setGoogleError({ message: "Finish creating your account first.", register: true });
    } catch (error) {
      const known = error instanceof ApiError;
      setGoogleError({
        message: known ? error.message : "Could not sign in with Google. Try again.",
        register: known && error.code === "GOOGLE_ACCOUNT_NOT_FOUND",
      });
    } finally {
      setGoogleBusy(false);
      // A challenge is single use. Ask for a new one whatever happened.
      setAttempt((value) => value + 1);
    }
  };

  const demo = config.data?.demo ?? null;
  const submitting = form.formState.isSubmitting;

  return (
    <div className="auth-stack">
      <GoogleButton purpose="SIGN_IN" onCredential={onGoogle} attempt={attempt} busy={googleBusy} />
      {googleError ? (
        <p role="alert" className="auth-alert">
          {googleError.message}{" "}
          {googleError.register ? <Link href="/register">Create an account</Link> : null}
        </p>
      ) : null}

      <Divider />

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            {...form.register("email")}
            aria-invalid={Boolean(form.formState.errors.email)}
          />
          <FieldError message={form.formState.errors.email?.message} />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-pressed={showPassword}
              className="mb-1 inline-flex min-h-8 items-center gap-1 rounded px-1 text-xs font-medium text-muted hover:text-ink"
            >
              {showPassword ? <EyeOff className="h-3.5 w-3.5" aria-hidden /> : <Eye className="h-3.5 w-3.5" aria-hidden />}
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          <Input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Your password"
            {...form.register("password")}
            aria-invalid={Boolean(form.formState.errors.password)}
          />
          <FieldError message={form.formState.errors.password?.message} />
        </div>

        {serverError ? (
          <p role="alert" className="auth-alert">
            {serverError}
          </p>
        ) : null}

        <Button type="submit" variant="gold" size="lg" className="w-full" disabled={submitting}>
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ArrowRight className="h-4 w-4" aria-hidden />}
          Sign in
        </Button>
      </form>

      {demo ? (
        <div className="auth-demo">
          <p>Sandbox demo accounts. Shown only where demo sign-in is switched on.</p>
          <div className="auth-demo-grid">
            {demo.accounts.map((account) => (
              <button
                key={account.email}
                type="button"
                disabled={submitting}
                title={account.email}
                onClick={() => {
                  form.setValue("email", account.email);
                  form.setValue("password", demo.password);
                  void onSubmit();
                }}
              >
                {account.role}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function RegisterForm() {
  const { register: createAccount, adopt, user, loading } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const form = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      displayName: "",
      email: "",
      password: "",
      role: searchParams.get("role") === "brand" ? "BRAND" : "CREATOR",
      organizationName: "",
    },
  });

  const role = form.watch("role");
  const [pending, setPending] = React.useState<{ credential: string; profile: GoogleProfile } | null>(null);
  const [googleError, setGoogleError] = React.useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  const [organization, setOrganization] = React.useState("");
  const [accepted, setAccepted] = React.useState(false);

  React.useEffect(() => {
    if (!loading && user) router.replace(homeFor(user));
  }, [loading, user, router]);

  /** First call learns who the person is. The account is created only by the second, after the terms are accepted. */
  const sendGoogle = async (credential: string, complete: boolean) => {
    setGoogleError(null);
    setServerError(null);
    setGoogleBusy(true);
    let keepChallenge = false;
    try {
      const result = await api<GoogleResult>("/auth/google", {
        method: "POST",
        body: JSON.stringify({
          credential,
          intent: "SIGN_UP",
          ...(complete
            ? { role, acceptTerms: true, ...(role === "BRAND" ? { organizationName: organization.trim() } : {}) }
            : {}),
        }),
      });
      if (result.status === "SIGNED_IN") {
        adopt(result.user);
        toast({
          title: complete ? "Account created" : `Welcome back, ${result.user.displayName.split(" ")[0]}`,
          ...(complete ? { description: "Your workspace is ready." } : {}),
          tone: "success",
        });
        router.replace(homeFor(result.user));
        return;
      }
      keepChallenge = true;
      setPending({ credential, profile: result.profile });
    } catch (error) {
      setPending(null);
      setGoogleError(error instanceof ApiError ? error.message : "Could not continue with Google. Try again.");
    } finally {
      setGoogleBusy(false);
      if (!keepChallenge) setAttempt((value) => value + 1);
    }
  };

  const organizationValid = role !== "BRAND" || organization.trim().length >= 2;

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      await createAccount({
        email: values.email,
        password: values.password,
        displayName: values.displayName,
        role: values.role,
        ...(values.role === "BRAND" && values.organizationName
          ? { organizationName: values.organizationName }
          : {}),
      });
      toast({ title: "Account created", description: "Your workspace is ready.", tone: "success" });
      router.replace(role === "BRAND" ? "/brand" : "/discover");
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : "Could not create the account. Try again.");
    }
  });

  const roleChoice = (
    <fieldset>
      <legend className="mb-2 text-xs font-semibold text-ink">I&apos;m joining as</legend>
      <div className="grid grid-cols-2 gap-2">
        {[
          { value: "CREATOR" as const, label: "Creator", body: "Find campaigns and earn", icon: Sparkles },
          { value: "BRAND" as const, label: "Brand", body: "Fund briefs and review work", icon: Building2 },
        ].map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => form.setValue("role", option.value)}
            className={cn(
              "min-h-11 rounded-xl border p-3 text-left transition-colors",
              role === option.value
                ? "border-gold bg-gold-pale"
                : "border-line-light bg-paper hover:border-ink/20",
            )}
            aria-pressed={role === option.value}
          >
            <option.icon className={cn("h-4 w-4", role === option.value ? "text-gold-deep" : "text-muted")} aria-hidden />
            <p className="mt-2 text-sm font-semibold text-ink">{option.label}</p>
            <p className="mt-0.5 text-xs leading-snug text-muted">{option.body}</p>
          </button>
        ))}
      </div>
    </fieldset>
  );

  if (pending) {
    const name = pending.profile.displayName ?? pending.profile.email;
    return (
      <form
        className="auth-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (accepted && organizationValid) void sendGoogle(pending.credential, true);
        }}
      >
        <div className="auth-identity">
          {pending.profile.avatarUrl ? (
            <img src={pending.profile.avatarUrl} alt="" referrerPolicy="no-referrer" />
          ) : (
            <span className="auth-identity-initial" aria-hidden>
              {name.charAt(0).toUpperCase()}
            </span>
          )}
          <div>
            <strong>{name}</strong>
            <span>{pending.profile.email}</span>
          </div>
        </div>

        {roleChoice}

        {role === "BRAND" ? (
          <div>
            <Label htmlFor="google-organization">Brand or company</Label>
            <Input
              id="google-organization"
              placeholder="Northstar Audio"
              value={organization}
              maxLength={80}
              onChange={(event) => setOrganization(event.target.value)}
            />
          </div>
        ) : null}

        <label className="auth-check">
          <input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
          <span>I agree to Zesk&apos;s pilot terms. No password is needed: you will sign in with Google.</span>
        </label>

        {googleError ? (
          <p role="alert" className="auth-alert">
            {googleError}
          </p>
        ) : null}

        <Button type="submit" variant="gold" size="lg" className="w-full" disabled={!accepted || !organizationValid || googleBusy}>
          {googleBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ArrowRight className="h-4 w-4" aria-hidden />}
          Create account
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          disabled={googleBusy}
          onClick={() => {
            setPending(null);
            setAccepted(false);
            setAttempt((value) => value + 1);
          }}
        >
          Use a different account
        </Button>
      </form>
    );
  }

  return (
    <div className="auth-stack">
      {roleChoice}

      <GoogleButton purpose="SIGN_UP" onCredential={(credential) => void sendGoogle(credential, false)} attempt={attempt} busy={googleBusy} />
      {googleError ? (
        <p role="alert" className="auth-alert">
          {googleError}
        </p>
      ) : null}

      <Divider />

      <form onSubmit={onSubmit} className="space-y-4" noValidate>

      <div>
        <Label htmlFor="displayName">{role === "BRAND" ? "Your name" : "Display name"}</Label>
        <Input
          id="displayName"
          autoComplete="name"
          placeholder={role === "BRAND" ? "Ananya Rao" : "Priya Sharma"}
          {...form.register("displayName")}
          aria-invalid={Boolean(form.formState.errors.displayName)}
        />
        <FieldError message={form.formState.errors.displayName?.message} />
      </div>

      {role === "BRAND" ? (
        <div>
          <Label htmlFor="organizationName">Brand or company</Label>
          <Input
            id="organizationName"
            placeholder="Northstar Audio"
            {...form.register("organizationName")}
            aria-invalid={Boolean(form.formState.errors.organizationName)}
          />
          <FieldError message={form.formState.errors.organizationName?.message} />
        </div>
      ) : null}

      <div>
        <Label htmlFor="register-email">Work email</Label>
        <Input
          id="register-email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          {...form.register("email")}
          aria-invalid={Boolean(form.formState.errors.email)}
        />
        <FieldError message={form.formState.errors.email?.message} />
      </div>

      <div>
        <div className="flex items-center justify-between">
          <Label htmlFor="register-password">Password</Label>
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            className="mb-1 inline-flex min-h-8 items-center gap-1 rounded px-1 text-xs font-medium text-muted hover:text-ink"
          >
            {showPassword ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
        <Input
          id="register-password"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="At least 10 characters"
          {...form.register("password")}
          aria-invalid={Boolean(form.formState.errors.password)}
        />
        <FieldError message={form.formState.errors.password?.message} />
        <p className="mt-1.5 text-xs text-muted-2">
          Needs a lowercase letter, an uppercase letter, and a number.
        </p>
      </div>

      {serverError ? (
        <p role="alert" className="auth-alert">
          {serverError}
        </p>
      ) : null}

      <Button type="submit" variant="gold" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
        Create account
      </Button>
      </form>
    </div>
  );
}
