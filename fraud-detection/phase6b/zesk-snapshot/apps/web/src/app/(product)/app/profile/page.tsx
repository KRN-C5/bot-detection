"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bell, CheckCircle2, CircleHelp, Link2, Link2Off, Loader2, LifeBuoy, RotateCw } from "lucide-react";
import {
  CREATOR_LANGUAGES,
  profileEditSchema,
  type CreatorProfileView,
  type ProfileEditInput,
  type SocialAccountView,
} from "@clipx/contracts";
import { AppShell } from "@/components/app-shell";
import { useAuth, useToast } from "@/components/providers";
import { ThemeSwitch } from "@/components/theme-switch";
import { Button, FieldError, Input, Label, Skeleton, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { SUPPORT, formatDateTime, platformLabel } from "@/lib/insights";
import { formatDate, humanize, initials } from "@/lib/utils";
import "@/app/styles/creator-insights.css";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  href: string | null;
  read: boolean;
  createdAt: string;
}

const NOTIFICATION_TOPICS: Array<{ types: string[]; label: string; description: string }> = [
  { types: ["SUBMISSION_RECEIVED", "SUBMISSION_APPROVED", "SUBMISSION_REJECTED"], label: "Submissions", description: "Received, approved or rejected." },
  { types: ["EARNINGS_AVAILABLE", "WITHDRAWAL_UPDATE"], label: "Money", description: "Earnings released and withdrawal updates." },
  { types: ["CAMPAIGN_APPROVED", "CAMPAIGN_FUNDED"], label: "Campaigns", description: "Campaign approval and funding (brand workspaces)." },
  { types: ["SYSTEM"], label: "Account and platform", description: "Changes that affect your account." },
];

export default function ProfilePage() {
  const { user } = useAuth();
  const workspace = user?.activeWorkspace;
  const section = user?.isAdmin ? "admin" : workspace?.type === "BRAND" ? "brand" : "creator";
  const rows: Array<[string, string | undefined | null]> = user
    ? [
        ["Email", user.email],
        ["Account type", user.isAdmin ? "Administrator" : humanize(workspace?.type ?? "Creator")],
        ["Workspace", workspace?.name],
        ["Workspace role", workspace?.role ? humanize(workspace.role) : undefined],
      ]
    : [];

  return (
    <AppShell section={section} title="Your profile" subtitle="How you appear on Zesk, your linked accounts, and your settings.">
      {user ? (
        <div className="ci-profile">
          <nav className="ci-profile-nav" aria-label="Profile sections">
            <a href="#profile-details">Profile</a>
            {section === "creator" ? <a href="#profile-accounts">Linked accounts</a> : null}
            <a href="#profile-notifications">Notifications</a>
            <a href="#profile-display">Display</a>
            <a href="#profile-help">Help</a>
          </nav>

          <ProfileForm />

          <section className="ci-section" aria-labelledby="profile-account">
            <h2 id="profile-account">Account</h2>
            <dl className="ci-dl">
              {rows.map(([label, value]) =>
                value ? (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          </section>

          {section === "creator" ? <LinkedAccounts /> : null}
          <Notifications />

          <section className="ci-section" id="profile-display" aria-labelledby="profile-display-title">
            <h2 id="profile-display-title">Display</h2>
            <p className="ci-section-lead">Saved on this device.</p>
            <div className="settings-row">
              <span>Light or dark theme</span>
              <ThemeSwitch />
            </div>
          </section>

          <section className="ci-section" id="profile-help" aria-labelledby="profile-help-title">
            <h2 id="profile-help-title">Help</h2>
            <p className="ci-section-lead">
              Questions about payouts, submissions or your account. The team reads every message and replies by email.
            </p>
            <div className="ci-actions">
              <Button asChild variant="outline">
                <Link href={SUPPORT.contactHref}>
                  <LifeBuoy size={16} aria-hidden /> {SUPPORT.contactLabel}
                </Link>
              </Button>
              <Button asChild variant="ghost">
                <Link href={SUPPORT.faqHref}>
                  <CircleHelp size={16} aria-hidden /> {SUPPORT.faqLabel}
                </Link>
              </Button>
            </div>
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}

type FormErrors = Partial<Record<"displayName" | "avatarUrl" | "bio" | "languages" | "form", string>>;

function ProfileForm() {
  const { refresh } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ["me", "profile"], queryFn: () => api<{ profile: CreatorProfileView }>("/me/profile") });
  const [draft, setDraft] = React.useState<CreatorProfileView | null>(null);
  const [errors, setErrors] = React.useState<FormErrors>({});
  const [avatarBroken, setAvatarBroken] = React.useState(false);

  React.useEffect(() => {
    if (profile.data && !draft) setDraft(profile.data.profile);
  }, [profile.data, draft]);

  const save = useMutation({
    mutationFn: (input: ProfileEditInput) =>
      api<{ profile: CreatorProfileView }>("/me/profile", { method: "PATCH", body: JSON.stringify(input) }),
    onSuccess: async (result) => {
      queryClient.setQueryData(["me", "profile"], result);
      setDraft(result.profile);
      await refresh();
      toast({ title: "Profile saved", tone: "success" });
    },
    onError: (error) => {
      const message = error instanceof ApiError ? error.message : "Your changes were not saved. Try again.";
      setErrors({ form: message });
    },
  });

  if (profile.isError) {
    return (
      <section className="ci-section" id="profile-details" aria-labelledby="profile-details-title">
        <h2 id="profile-details-title">Profile</h2>
        <div className="ci-failed" role="alert">
          <AlertTriangle aria-hidden size={20} />
          <div>
            <p className="ci-failed-title">Your profile could not load</p>
            <Button variant="outline" size="sm" onClick={() => void profile.refetch()}>
              <RotateCw size={14} aria-hidden /> Try again
            </Button>
          </div>
        </div>
      </section>
    );
  }

  if (!draft) {
    return (
      <section className="ci-section" id="profile-details" aria-labelledby="profile-details-title" aria-busy="true">
        <h2 id="profile-details-title">Profile</h2>
        <p className="sr-only" role="status">
          Loading your profile…
        </p>
        <div aria-hidden className="grid gap-3">
          <Skeleton className="h-16 w-16 rounded-full" />
          <Skeleton className="h-11" />
          <Skeleton className="h-28" />
        </div>
      </section>
    );
  }

  const original = profile.data?.profile;
  const update = (changes: Partial<CreatorProfileView>) => setDraft((value) => (value ? { ...value, ...changes } : value));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!original) return;
    const input: ProfileEditInput = {};
    if (draft.displayName.trim() !== original.displayName) input.displayName = draft.displayName;
    const avatar = draft.avatarUrl?.trim() ? draft.avatarUrl.trim() : null;
    if (avatar !== original.avatarUrl) input.avatarUrl = avatar;
    if (draft.isCreator) {
      const bio = draft.bio?.trim() ? draft.bio.trim() : null;
      if (bio !== original.bio) input.bio = bio;
      if (draft.languages.join("|") !== original.languages.join("|")) input.languages = draft.languages as ProfileEditInput["languages"];
    }
    if (Object.keys(input).length === 0) {
      setErrors({});
      toast({ title: "Nothing to save", description: "Your profile already matches." });
      return;
    }
    const parsed = profileEditSchema.safeParse(input);
    if (!parsed.success) {
      const next: FormErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof FormErrors;
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  };

  const avatarSrc = draft.avatarUrl?.startsWith("https://") && !avatarBroken ? draft.avatarUrl : null;
  const bioLength = draft.bio?.length ?? 0;

  return (
    <section className="ci-section" id="profile-details" aria-labelledby="profile-details-title">
      <h2 id="profile-details-title">Profile</h2>
      <p className="ci-section-lead">
        {draft.isCreator
          ? "Brands see your name, photo, bio and languages when they review your work."
          : "Your name and photo appear in your workspace."}
        {draft.username ? ` Your handle is @${draft.username}.` : ""}
      </p>

      <form className="ci-form" onSubmit={submit} noValidate>
        <div className="ci-avatar-row">
          <span className="ci-avatar" aria-hidden>
            {avatarSrc ? (
              <img src={avatarSrc} alt="" onError={() => setAvatarBroken(true)} />
            ) : (
              initials(draft.displayName || "?")
            )}
          </span>
          <div className="ci-avatar-field">
            <Label htmlFor="profile-avatar">Photo link</Label>
            <Input
              id="profile-avatar"
              type="url"
              inputMode="url"
              placeholder="https://…/photo.jpg"
              value={draft.avatarUrl ?? ""}
              aria-invalid={Boolean(errors.avatarUrl) || undefined}
              aria-describedby="profile-avatar-help profile-avatar-error"
              onChange={(event) => {
                setAvatarBroken(false);
                update({ avatarUrl: event.target.value });
              }}
            />
            <p id="profile-avatar-help" className="ci-help">
              {avatarBroken ? "That link did not load as an image. " : ""}A square image link that starts with https://. Photo upload is not available yet.
            </p>
            <FieldError id="profile-avatar-error" message={errors.avatarUrl} />
            {draft.avatarUrl ? (
              <button type="button" className="ci-link-button" onClick={() => update({ avatarUrl: null })}>
                Remove photo
              </button>
            ) : null}
          </div>
        </div>

        <div>
          <Label htmlFor="profile-name">Display name</Label>
          <Input
            id="profile-name"
            autoComplete="name"
            value={draft.displayName}
            aria-invalid={Boolean(errors.displayName) || undefined}
            aria-describedby="profile-name-error"
            onChange={(event) => update({ displayName: event.target.value })}
          />
          <FieldError id="profile-name-error" message={errors.displayName} />
        </div>

        {draft.isCreator ? (
          <>
            <div>
              <Label htmlFor="profile-bio">Bio</Label>
              <Textarea
                id="profile-bio"
                maxLength={280}
                value={draft.bio ?? ""}
                aria-invalid={Boolean(errors.bio) || undefined}
                aria-describedby="profile-bio-count profile-bio-error"
                placeholder="What you make and who watches it."
                onChange={(event) => update({ bio: event.target.value })}
              />
              <p id="profile-bio-count" className="ci-help tabular-nums">
                {bioLength} of 280 characters
              </p>
              <FieldError id="profile-bio-error" message={errors.bio} />
            </div>

            <fieldset className="ci-fieldset" aria-describedby="profile-languages-error">
              <legend>Languages you create in</legend>
              <div className="ci-checks">
                {CREATOR_LANGUAGES.map((language) => {
                  const checked = draft.languages.includes(language);
                  return (
                    <label key={language} className="ci-check" data-checked={checked || undefined}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event) =>
                          update({
                            languages: event.target.checked
                              ? [...draft.languages, language]
                              : draft.languages.filter((value) => value !== language),
                          })
                        }
                      />
                      {language}
                    </label>
                  );
                })}
              </div>
              <FieldError id="profile-languages-error" message={errors.languages} />
            </fieldset>
          </>
        ) : null}

        {errors.form ? (
          <p className="ci-error" role="alert">
            {errors.form}
          </p>
        ) : null}

        <div className="ci-actions">
          <Button type="submit" variant="primary" disabled={save.isPending}>
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {save.isPending ? "Saving…" : "Save profile"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={save.isPending}
            onClick={() => {
              if (original) setDraft(original);
              setErrors({});
              setAvatarBroken(false);
            }}
          >
            Discard changes
          </Button>
        </div>
      </form>
    </section>
  );
}

const ACCOUNT_STATE: Record<SocialAccountView["state"], { label: string; icon: typeof Link2; tone: string }> = {
  connected: { label: "Connected", icon: CheckCircle2, tone: "green" },
  disconnected: { label: "Disconnected", icon: Link2Off, tone: "neutral" },
  error: { label: "Needs attention", icon: AlertTriangle, tone: "red" },
};

function LinkedAccounts() {
  const accounts = useQuery({
    queryKey: ["me", "social-accounts"],
    queryFn: () => api<{ items: SocialAccountView[]; connect: { available: boolean; platforms: string[] } }>("/me/social-accounts"),
  });

  return (
    <section className="ci-section" id="profile-accounts" aria-labelledby="profile-accounts-title" aria-busy={accounts.isFetching}>
      <h2 id="profile-accounts-title">Linked accounts</h2>
      <p className="ci-section-lead">The channels your submissions are verified against.</p>

      {accounts.isLoading ? (
        <p className="ci-checking" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking your linked accounts…
        </p>
      ) : accounts.isError ? (
        <div className="ci-failed" role="alert">
          <AlertTriangle aria-hidden size={20} />
          <div>
            <p className="ci-failed-title">We could not check your linked accounts</p>
            <p>This does not change them. Try again in a moment.</p>
            <Button variant="outline" size="sm" onClick={() => void accounts.refetch()}>
              <RotateCw size={14} aria-hidden /> Try again
            </Button>
          </div>
        </div>
      ) : (
        <>
          {accounts.data!.items.length === 0 ? (
            <p className="ci-stage-empty">No accounts are linked to your profile yet.</p>
          ) : (
            <ul className="ci-list">
              {accounts.data!.items.map((account) => {
                const state = ACCOUNT_STATE[account.state];
                const Icon = state.icon;
                return (
                  <li key={account.id}>
                    <div className="ci-list-main">
                      <p className="ci-item-title">
                        {platformLabel(account.platform)} <span className="ci-muted">{account.handle}</span>
                      </p>
                      <p className="ci-item-detail">
                        {account.ownershipVerifiedAt ? `Ownership verified ${formatDate(account.ownershipVerifiedAt)}` : "Ownership not verified"}
                        {account.lastSyncedAt ? ` · Last checked ${formatDateTime(account.lastSyncedAt)}` : ""}
                      </p>
                    </div>
                    <span className="ci-state" data-tone={state.tone}>
                      <Icon size={13} aria-hidden /> {state.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {!accounts.data!.connect.available ? (
            <div className="ci-unavailable">
              <p>
                <strong>Connecting a new account from Zesk is not available yet.</strong> There is no YouTube, Instagram,
                TikTok, X or Facebook sign-in built in today, so submissions are verified by the review team instead. If
                an account here is wrong,
                <Link href={SUPPORT.contactHref}>{SUPPORT.contactLabel.toLowerCase()}</Link>.
              </p>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function Notifications() {
  const queryClient = useQueryClient();
  const notifications = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api<{ unread: number; items: NotificationItem[] }>("/notifications"),
  });
  const markRead = useMutation({
    mutationFn: (id: string) => api(`/notifications/${encodeURIComponent(id)}/read`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const items = notifications.data?.items ?? [];
  const recent = items.slice(0, 5);

  return (
    <section className="ci-section" id="profile-notifications" aria-labelledby="profile-notifications-title">
      <h2 id="profile-notifications-title">Notifications</h2>
      <p className="ci-section-lead">
        Zesk tells you about these in the app. Email and phone alerts are not available yet, so there is nothing to switch
        on or off here.
      </p>
      <ul className="ci-topics">
        {NOTIFICATION_TOPICS.map((topic) => (
          <li key={topic.label}>
            <Bell size={16} aria-hidden />
            <span>
              <strong>{topic.label}</strong> {topic.description}
            </span>
          </li>
        ))}
      </ul>

      <h3 className="ci-subhead">
        Recent{notifications.data ? ` · ${notifications.data.unread} unread` : ""}
      </h3>
      {notifications.isLoading ? (
        <p className="ci-checking" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading notifications…
        </p>
      ) : notifications.isError ? (
        <div className="ci-failed" role="alert">
          <AlertTriangle aria-hidden size={20} />
          <div>
            <p className="ci-failed-title">Notifications could not load</p>
            <Button variant="outline" size="sm" onClick={() => void notifications.refetch()}>
              <RotateCw size={14} aria-hidden /> Try again
            </Button>
          </div>
        </div>
      ) : recent.length === 0 ? (
        <p className="ci-stage-empty">No notifications yet. Updates about your submissions and money will appear here.</p>
      ) : (
        <ul className="ci-list">
          {recent.map((item) => (
            <li key={item.id} data-unread={!item.read || undefined}>
              <div className="ci-list-main">
                <p className="ci-item-title">
                  {!item.read ? <span className="sr-only">Unread: </span> : null}
                  {item.href ? <Link href={item.href}>{item.title}</Link> : item.title}
                </p>
                <p className="ci-item-detail">
                  {item.body} · {formatDateTime(item.createdAt)}
                </p>
              </div>
              {!item.read ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={markRead.isPending && markRead.variables === item.id}
                  onClick={() => markRead.mutate(item.id)}
                  aria-label={`Mark "${item.title}" as read`}
                >
                  Mark read
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
