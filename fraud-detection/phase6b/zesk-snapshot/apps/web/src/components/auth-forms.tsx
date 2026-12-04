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
import { ApiError } from "@/lib/api";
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

const DEMO_ACCOUNTS = [
  { role: "Creator", email: "creator1@clipx.test" },
  { role: "Brand", email: "brand@clipx.test" },
  { role: "Admin", email: "admin@clipx.test" },
];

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
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">
            {mode === "login"
              ? "Use a demo account below or your own credentials."
              : "Creators earn from campaigns. Brands fund campaigns and review the work."}
          </p>

          <div className="mt-7">{mode === "login" ? <LoginForm /> : <RegisterForm />}</div>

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
  const { login, user, loading } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  React.useEffect(() => {
    if (!loading && user) router.replace(safeNext(searchParams.get("next")) ?? "/discover");
  }, [loading, user, router, searchParams]);

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const signedIn = await login(values.email, values.password);
      toast({ title: `Welcome back, ${signedIn.displayName.split(" ")[0]}`, tone: "success" });
      router.replace(safeNext(searchParams.get("next")) ?? "/discover");
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : "Could not sign in. Try again.");
    }
  });

  return (
    <div>
      <div className="rounded-xl border border-line-light bg-paper-2 p-3">
        <p className="px-1 text-xs font-semibold text-muted-2">
          Demo accounts, password Demo#12345
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {DEMO_ACCOUNTS.map((account) => (
            <button
              key={account.email}
              type="button"
              onClick={() => {
                form.setValue("email", account.email);
                form.setValue("password", "Demo#12345");
                void onSubmit();
              }}
              className="min-h-11 rounded-lg border border-line-light bg-paper px-2 py-2 text-center transition-colors hover:border-gold hover:bg-gold-pale"
            >
              <span className="block text-xs font-semibold text-ink">{account.role}</span>
              <span className="mt-0.5 block truncate text-xs text-muted">{account.email}</span>
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={onSubmit} className="mt-6 space-y-4">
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
              className="mb-1 inline-flex min-h-8 items-center gap-1 rounded px-1 text-xs font-medium text-muted hover:text-ink"
            >
              {showPassword ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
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
          <p role="alert" className="rounded-lg bg-[var(--danger-bg)] px-3 py-2.5 text-sm text-danger">
            {serverError}
          </p>
        ) : null}

        <Button type="submit" variant="gold" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
          Sign in
        </Button>
      </form>
    </div>
  );
}

function RegisterForm() {
  const { register: createAccount, user, loading } = useAuth();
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

  React.useEffect(() => {
    if (!loading && user) router.replace("/discover");
  }, [loading, user, router]);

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
      router.replace("/discover");
    } catch (error) {
      setServerError(error instanceof ApiError ? error.message : "Could not create the account. Try again.");
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4">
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
                "rounded-xl border p-3 text-left transition",
                role === option.value
                  ? "border-gold bg-gold-pale"
                  : "border-line-light bg-paper hover:border-ink/20",
              )}
              aria-pressed={role === option.value}
            >
              <option.icon className={cn("h-4 w-4", role === option.value ? "text-gold-deep" : "text-muted")} />
              <p className="mt-2 text-xs font-semibold text-ink">{option.label}</p>
              <p className="mt-0.5 text-xs leading-snug text-muted">{option.body}</p>
            </button>
          ))}
        </div>
      </fieldset>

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
        <p role="alert" className="rounded-lg bg-[var(--danger-bg)] px-3 py-2.5 text-sm text-danger">
          {serverError}
        </p>
      ) : null}

      <Button type="submit" variant="gold" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
        Create account
      </Button>
    </form>
  );
}
