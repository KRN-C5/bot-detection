"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import * as React from "react";
import { ArrowLeft, ArrowRight, Check, ImagePlus, Link2, Loader2, Lock, Plus, Trash2, Unlock, X } from "lucide-react";
import { parseRupeesToMinor } from "@clipx/utilities/money";
import { CAMPAIGN_CATEGORIES, type PublicCampaign } from "@clipx/contracts";
import { AppShell } from "@/components/app-shell";
import { CampaignCard } from "@/components/campaign-card";
import { RESOURCE_META } from "@/components/campaign/resources";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/dialog";
import { PLATFORM_NAMES, PlatformIcon } from "@/components/os/platform-icon";
import { Listbox } from "@/components/os/select";
import { Segmented } from "@/components/os/segmented";
import { InfoTip, Tip } from "@/components/os/tooltip";
import { Button, FieldError, Input, Label, Textarea } from "@/components/ui";
import { useAuth, useToast } from "@/components/providers";
import { api, ApiError } from "@/lib/api";
import { cn, formatDate, getCookie, rupees, rupeesCompact } from "@/lib/utils";

const PLATFORMS = ["INSTAGRAM", "YOUTUBE", "TIKTOK", "FACEBOOK", "X"] as const;
const CONTENT_TYPES = [
  { value: "CLIPPING", label: "Clipping", hint: "Creators cut short clips from your footage" },
  { value: "UGC", label: "Organic UGC", hint: "Creators film their own video" },
  { value: "SPONSORED_ORIGINAL", label: "Sponsored original", hint: "A full original piece for your brand" },
  { value: "SOUND_PROMOTION", label: "Sound promotion", hint: "Posts that use your audio" },
  { value: "LOGO_PLACEMENT", label: "Logo placement", hint: "Your mark placed inside their content" },
  { value: "SLIDESHOW", label: "Slideshow", hint: "Photo carousels and slides" },
  { value: "CUSTOM", label: "Custom", hint: "Describe it in the brief" },
] as const;
const VISIBILITY = [
  { value: "PUBLIC", label: "Open" },
  { value: "APPLICATION", label: "Apply first" },
  { value: "PRIVATE", label: "Invite only" },
] as const;
const VISIBILITY_TIP: Record<string, string> = {
  PUBLIC: "Any creator can join.",
  APPLICATION: "Creators apply; you accept who joins.",
  PRIVATE: "Hidden from Discover. Only people you invite.",
};
const STEPS = ["Identity", "Content", "Budget", "Requirements", "Resources", "Review"] as const;
const DRAFT_KEY = "zesk.campaign-draft.v2";
const BRAND_FEE_BPS = 1000n;

function parseMinor(value: string | undefined): bigint | null {
  if (!value?.trim()) return null;
  try {
    return parseRupeesToMinor(value);
  } catch {
    return null;
  }
}
const dateInput = (date: Date): string => date.toISOString().slice(0, 10);

const schema = z
  .object({
    title: z.string().trim().min(4, "Give it a name creators will recognise.").max(100),
    category: z.enum(CAMPAIGN_CATEGORIES, { message: "Pick a category." }),
    coverImageUrl: z.string().nullable(),
    contentType: z.enum(["CLIPPING", "UGC", "LOGO_PLACEMENT", "SOUND_PROMOTION", "SLIDESHOW", "SPONSORED_ORIGINAL", "CUSTOM"]),
    visibility: z.enum(["PUBLIC", "APPLICATION", "PRIVATE"]),
    platforms: z.array(z.enum(PLATFORMS)).min(1, "Choose at least one platform."),
    budget: z.string().refine((value) => (parseMinor(value) ?? 0n) >= 500_000n, "The minimum budget is ₹5,000."),
    rate: z.string().refine((value) => (parseMinor(value) ?? 0n) > 0n, "Enter a rate per 1,000 views."),
    cap: z.string().refine((value) => !value.trim() || (parseMinor(value) ?? 0n) > 0n, "Enter an amount, or leave it empty for no cap."),
    minimumEligibleViews: z.coerce.number({ message: "Enter a number." }).int().min(0).max(10_000_000),
    description: z.string().trim().min(20, "Write at least a sentence or two.").max(4000),
    requirements: z.array(z.object({ text: z.string().trim().max(140) })).max(8),
    hashtags: z.string().trim().max(300),
    mentions: z.string().trim().max(300),
    startsAt: z.string().min(1),
    endsAt: z.string().min(1),
    trackingPeriodDays: z.coerce.number({ message: "Enter a number." }).int().min(1).max(90),
    requiresDraftReview: z.boolean(),
    resources: z
      .array(
        z.object({
          title: z.string().trim().min(2, "Name this link.").max(80),
          url: z.string().trim().regex(/^https:\/\/[^\s]+\.[^\s]+$/, "Use a full https:// link."),
          membersOnly: z.boolean(),
        }),
      )
      .max(12),
  })
  .superRefine((value, context) => {
    if (new Date(value.endsAt).getTime() <= new Date(value.startsAt).getTime()) {
      context.addIssue({ code: "custom", path: ["endsAt"], message: "The end date must be after the start." });
    }
    const budget = parseMinor(value.budget);
    const rate = parseMinor(value.rate);
    const cap = parseMinor(value.cap);
    if (budget && cap && cap > budget) context.addIssue({ code: "custom", path: ["cap"], message: "The cap cannot be more than the budget." });
    if (rate && cap && cap < (rate * BigInt(Number(value.minimumEligibleViews) || 0)) / 1000n) {
      context.addIssue({ code: "custom", path: ["cap"], message: "The cap is below what a post earns at the minimum views." });
    }
  });

type Values = z.infer<typeof schema>;
type FieldName = keyof Values;

const STEP_FIELDS: FieldName[][] = [
  ["title", "category"],
  ["contentType", "platforms", "visibility"],
  ["budget", "rate", "cap", "minimumEligibleViews"],
  ["description", "requirements", "hashtags", "mentions", "startsAt", "endsAt", "trackingPeriodDays"],
  ["resources"],
  [],
];

function defaults(): Values {
  return {
    title: "",
    category: undefined as unknown as Values["category"],
    coverImageUrl: null,
    contentType: "UGC",
    visibility: "PUBLIC",
    platforms: ["INSTAGRAM", "YOUTUBE"],
    budget: "50000",
    rate: "100",
    cap: "5000",
    minimumEligibleViews: 1000,
    description: "",
    requirements: [{ text: "" }],
    hashtags: "#ZeskPartner",
    mentions: "",
    startsAt: dateInput(new Date()),
    endsAt: dateInput(new Date(Date.now() + 30 * 86_400_000)),
    trackingPeriodDays: 30,
    requiresDraftReview: false,
    resources: [],
  };
}

const splitTags = (value: string) =>
  value
    .split(/[,\s]+/)
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 10);

export default function NewCampaignPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { user } = useAuth();
  const [step, setStep] = React.useState(0);
  const [direction, setDirection] = React.useState<1 | -1>(1);
  const [reached, setReached] = React.useState(0);
  const [confirming, setConfirming] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [restored, setRestored] = React.useState(false);
  const [savedAt, setSavedAt] = React.useState<number | null>(null);
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  const form = useForm<Values>({ resolver: zodResolver(schema) as never, defaultValues: defaults(), mode: "onTouched" });
  const values = useWatch({ control: form.control }) as Values;
  const errors = form.formState.errors;

  // Draft recovery: the form is saved on this device as it changes and restored on return.
  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const stored = JSON.parse(raw) as { values: Values; step: number };
      if (stored.values?.title || stored.values?.description) {
        form.reset({ ...defaults(), ...stored.values });
        setStep(Math.min(STEPS.length - 1, stored.step ?? 0));
        setReached(Math.min(STEPS.length - 1, stored.step ?? 0));
        setRestored(true);
      }
    } catch {
      /* A corrupt draft is ignored. */
    }
  }, [form]);

  React.useEffect(() => {
    if (!form.formState.isDirty && !restored) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ values, step }));
        setSavedAt(Date.now());
      } catch {
        /* Storage full or blocked: the form still works. */
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [values, step, form.formState.isDirty, restored]);

  // Moving between steps saves at once, so a reload right after "Continue" lands on the same step.
  const latest = React.useRef(values);
  latest.current = values;
  React.useEffect(() => {
    if (!form.formState.isDirty && !restored) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ values: latest.current, step }));
    } catch {
      /* Storage unavailable. */
    }
  }, [step]);

  const discardDraft = () => {
    window.localStorage.removeItem(DRAFT_KEY);
    form.reset(defaults());
    setStep(0);
    setReached(0);
    setRestored(false);
    setSavedAt(null);
  };

  const go = async (target: number) => {
    if (target > step) {
      // Every step between here and there must be valid before moving forward.
      for (let index = step; index < target; index += 1) {
        const valid = await form.trigger(STEP_FIELDS[index]!, { shouldFocus: true });
        if (!valid) {
          if (index !== step) {
            setDirection(1);
            setStep(index);
          }
          return;
        }
      }
    }
    setDirection(target > step ? 1 : -1);
    setStep(target);
    setReached((current) => Math.max(current, target));
    window.requestAnimationFrame(() => headingRef.current?.focus());
  };

  const budgetMinor = parseMinor(values.budget);
  const rateMinor = parseMinor(values.rate);
  const capMinor = parseMinor(values.cap);
  const feeMinor = budgetMinor ? (budgetMinor * BRAND_FEE_BPS) / 10_000n : null;
  const minPayout = rateMinor ? (rateMinor * BigInt(Number(values.minimumEligibleViews) || 0)) / 1000n : null;

  const preview: PublicCampaign = React.useMemo(
    () => ({
      id: "preview",
      slug: `preview-${(values.title || "campaign").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      title: values.title || "Campaign name",
      description: values.description ?? "",
      contentType: values.contentType,
      rewardModel: "CPM",
      visibility: values.visibility,
      status: "ACTIVE",
      currency: "INR",
      rewardBudgetMinor: (budgetMinor ?? 0n).toString(),
      allocatedMinor: "0",
      reservedMinor: "0",
      startsAt: values.startsAt ? new Date(values.startsAt).toISOString() : null,
      endsAt: values.endsAt ? new Date(`${values.endsAt}T23:59:59Z`).toISOString() : null,
      brand: { id: "preview", name: user?.activeWorkspace?.name ?? "Your brand", logoUrl: null },
      platforms: values.platforms ?? [],
      rateLabel: rateMinor ? `₹${Number(rateMinor) / 100} / 1K views` : "Rate",
      rules: rateMinor
        ? {
            ratePerThousandMinor: rateMinor.toString(),
            perSubmissionCapMinor: capMinor ? capMinor.toString() : null,
            minimumEligibleViews: Number(values.minimumEligibleViews) || 0,
            trackingPeriodDays: Number(values.trackingPeriodDays) || 30,
            requiredHashtags: [],
            requiredMentions: [],
          }
        : null,
      ruleVersionId: null,
      creatorCount: 0,
      capacityPercent: 0,
      isDemo: false,
      version: 0,
      category: values.category ?? null,
      coverImageUrl: values.coverImageUrl ?? null,
      remainingMinor: (budgetMinor ?? 0n).toString(),
    }),
    [values, budgetMinor, rateMinor, capMinor, user],
  );

  const create = useMutation({
    mutationFn: async (input: Values) => {
      const created = await api<{ campaign: PublicCampaign }>("/campaigns", {
        method: "POST",
        body: JSON.stringify({
          title: input.title,
          description: input.description,
          contentType: input.contentType,
          rewardModel: "CPM",
          visibility: input.visibility,
          platforms: input.platforms,
          category: input.category,
          coverImageUrl: input.coverImageUrl,
          contentRequirements: input.requirements.map((item) => item.text.trim()).filter((text) => text.length >= 3),
          requiresDraftReview: input.requiresDraftReview,
          rewardBudgetMinor: parseRupeesToMinor(input.budget).toString(),
          startsAt: new Date(`${input.startsAt}T00:00:00.000Z`).toISOString(),
          endsAt: new Date(`${input.endsAt}T23:59:59.000Z`).toISOString(),
          rules: {
            type: "CPM",
            ratePerThousandMinor: parseRupeesToMinor(input.rate).toString(),
            perSubmissionCapMinor: input.cap.trim() ? parseRupeesToMinor(input.cap).toString() : null,
            perCreatorCapMinor: null,
            minimumEligibleViews: input.minimumEligibleViews,
            trackingPeriodDays: input.trackingPeriodDays,
            requiredHashtags: splitTags(input.hashtags),
            requiredMentions: splitTags(input.mentions),
          },
          resources: input.resources,
        }),
      });
      // The campaign exists as a draft from here; sending it for review is a second, separate step.
      try {
        await api(`/campaigns/${created.campaign.id}/submit-for-review`, {
          method: "POST",
          body: JSON.stringify({ expectedVersion: created.campaign.version }),
        });
        return { campaign: created.campaign, submitted: true };
      } catch {
        return { campaign: created.campaign, submitted: false };
      }
    },
    onSuccess: ({ submitted }) => {
      window.localStorage.removeItem(DRAFT_KEY);
      toast(
        submitted
          ? { title: "Sent for review", description: "You can fund it once Zesk approves the brief.", tone: "success" }
          : { title: "Saved as a draft", description: "It could not be sent for review. Send it from your overview.", tone: "error" },
      );
      router.push("/brand");
    },
    onError: (error) => {
      setConfirming(false);
      setServerError(error instanceof ApiError ? error.message : "The campaign could not be created. Nothing was saved; try again.");
    },
  });

  const requirements = values.requirements ?? [];
  const resources = values.resources ?? [];

  return (
    <AppShell
      section="brand"
      title="New campaign"
      actions={
        <span className="wiz-saved" role="status">
          {savedAt ? (
            <>
              <Check size={12} aria-hidden /> Draft saved
            </>
          ) : null}
        </span>
      }
    >
      {restored ? (
        <div className="wiz-restored" role="status">
          <span>Picked up where you left off.</span>
          <button type="button" onClick={discardDraft}>
            Start over
          </button>
          <button type="button" aria-label="Dismiss" onClick={() => setRestored(false)}>
            <X size={13} aria-hidden />
          </button>
        </div>
      ) : null}

      <div className="wiz">
        <div className="wiz-main">
          <ol className="wiz-steps" aria-label="Progress">
            {STEPS.map((label, index) => {
              const state = index === step ? "current" : index < step ? "done" : index <= reached ? "open" : "locked";
              return (
                <li key={label} data-state={state}>
                  <button type="button" disabled={state === "locked"} aria-current={index === step ? "step" : undefined} onClick={() => void go(index)}>
                    <span className="wiz-dot" aria-hidden>
                      {index < step ? <Check size={11} strokeWidth={3} /> : index + 1}
                    </span>
                    <span className="wiz-step-label">{label}</span>
                  </button>
                </li>
              );
            })}
            <span className="wiz-progress" aria-hidden style={{ transform: `scaleX(${step / (STEPS.length - 1)})` }} />
          </ol>

          <form
            className="os-panel wiz-panel"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (step < STEPS.length - 1) void go(step + 1);
              else void form.handleSubmit(() => setConfirming(true))();
            }}
          >
            <div key={step} className="wiz-body" data-direction={direction}>
              <h2 ref={headingRef} tabIndex={-1} className="wiz-title">
                {["Name it", "What creators make", "Budget and payout", "The brief", "Reference materials", "Review and publish"][step]}
              </h2>

              {step === 0 ? (
                <>
                  <div>
                    <Label htmlFor="title">Campaign name</Label>
                    <Input id="title" autoFocus placeholder="The 5AM Club" aria-invalid={Boolean(errors.title)} {...form.register("title")} />
                    <FieldError message={errors.title?.message} />
                  </div>
                  <div>
                    <Label id="category-label">Category</Label>
                    <Controller
                      control={form.control}
                      name="category"
                      render={({ field }) => (
                        <Listbox
                          aria-labelledby="category-label"
                          aria-invalid={Boolean(errors.category)}
                          placeholder="Choose a category"
                          value={field.value}
                          onValueChange={field.onChange}
                          options={CAMPAIGN_CATEGORIES.map((name) => ({ value: name, label: name }))}
                        />
                      )}
                    />
                    <FieldError message={errors.category ? "Pick a category." : undefined} />
                  </div>
                  <CoverField value={values.coverImageUrl ?? null} onChange={(url) => form.setValue("coverImageUrl", url, { shouldDirty: true })} />
                </>
              ) : null}

              {step === 1 ? (
                <>
                  <div>
                    <Label id="type-label">Content type</Label>
                    <Controller
                      control={form.control}
                      name="contentType"
                      render={({ field }) => (
                        <Listbox aria-labelledby="type-label" value={field.value} onValueChange={field.onChange} options={CONTENT_TYPES} />
                      )}
                    />
                  </div>
                  <fieldset>
                    <legend className="wiz-legend">Platforms</legend>
                    <div className="plat-grid">
                      {PLATFORMS.map((platform) => {
                        const selected = (values.platforms ?? []).includes(platform);
                        return (
                          <button
                            key={platform}
                            type="button"
                            className="plat-tile"
                            aria-pressed={selected}
                            onClick={() =>
                              form.setValue(
                                "platforms",
                                selected ? values.platforms.filter((item) => item !== platform) : [...(values.platforms ?? []), platform],
                                { shouldValidate: true, shouldDirty: true },
                              )
                            }
                          >
                            <PlatformIcon platform={platform} size={20} tone={selected} />
                            <span>{PLATFORM_NAMES[platform]}</span>
                            <i aria-hidden>{selected ? <Check size={10} strokeWidth={3.5} /> : null}</i>
                          </button>
                        );
                      })}
                    </div>
                    <FieldError message={errors.platforms?.message} />
                  </fieldset>
                  <div>
                    <Label className="os-titletip">
                      Who can join
                      <InfoTip label={VISIBILITY_TIP[values.visibility] ?? ""} />
                    </Label>
                    <Segmented label="Who can join" value={values.visibility} onChange={(value) => form.setValue("visibility", value, { shouldDirty: true })} options={VISIBILITY} />
                    <p className="wiz-help">{VISIBILITY_TIP[values.visibility]}</p>
                  </div>
                </>
              ) : null}

              {step === 2 ? (
                <>
                  <div className="wiz-two">
                    <MoneyField id="budget" label="Reward budget" tip="Everything creators can earn in total. Minimum ₹5,000." error={errors.budget?.message} register={form.register("budget")} />
                    <MoneyField id="rate" label="Rate per 1,000 views" tip="Paid on verified views only." error={errors.rate?.message} register={form.register("rate")} />
                    <MoneyField id="cap" label="Max per post" tip="The most one post can earn. Leave empty for no cap." error={errors.cap?.message} register={form.register("cap")} optional />
                    <div>
                      <Label htmlFor="min" className="os-titletip">
                        Minimum views
                        <InfoTip label="A post earns nothing until it reaches this many verified views." />
                      </Label>
                      <Input id="min" inputMode="numeric" aria-invalid={Boolean(errors.minimumEligibleViews)} {...form.register("minimumEligibleViews")} />
                      <FieldError message={errors.minimumEligibleViews?.message} />
                    </div>
                  </div>
                  <div className="fund" aria-live="polite">
                    <div className="fund-bar" aria-hidden>
                      <span style={{ flexGrow: 100 }} />
                      <span style={{ flexGrow: 10 }} />
                    </div>
                    <dl>
                      <div>
                        <dt>
                          <i className="dot dot-settled" aria-hidden />
                          To creators
                        </dt>
                        <dd className="tabular-nums">{budgetMinor ? rupees(budgetMinor) : "—"}</dd>
                      </div>
                      <div>
                        <dt>
                          <i className="dot dot-left" aria-hidden />
                          Zesk fee, 10%
                        </dt>
                        <dd className="tabular-nums">{feeMinor !== null ? rupees(feeMinor) : "—"}</dd>
                      </div>
                      <div className="fund-total">
                        <dt>You pay at funding</dt>
                        <dd className="tabular-nums">{budgetMinor && feeMinor !== null ? rupees(budgetMinor + feeMinor) : "—"}</dd>
                      </div>
                    </dl>
                  </div>
                </>
              ) : null}

              {step === 3 ? (
                <>
                  <div>
                    <Label htmlFor="description">Brief</Label>
                    <Textarea id="description" rows={4} placeholder="What to make, the tone, and what to avoid." aria-invalid={Boolean(errors.description)} {...form.register("description")} />
                    <FieldError message={errors.description?.message} />
                  </div>
                  <fieldset>
                    <legend className="wiz-legend os-titletip">
                      Must-haves
                      <InfoTip label="Short, checkable rules. Creators see them as a list." />
                    </legend>
                    <ul className="rows">
                      {requirements.map((_, index) => (
                        <li key={index}>
                          <Input aria-label={`Requirement ${index + 1}`} placeholder="Product visible in the first 3 seconds" {...form.register(`requirements.${index}.text` as const)} />
                          <Tip label="Remove">
                            <button
                              type="button"
                              className="row-remove"
                              aria-label={`Remove requirement ${index + 1}`}
                              onClick={() => form.setValue("requirements", requirements.filter((__, position) => position !== index), { shouldDirty: true })}
                            >
                              <X size={14} aria-hidden />
                            </button>
                          </Tip>
                        </li>
                      ))}
                    </ul>
                    {requirements.length < 8 ? (
                      <button type="button" className="row-add" onClick={() => form.setValue("requirements", [...requirements, { text: "" }], { shouldDirty: true })}>
                        <Plus size={13} aria-hidden /> Add
                      </button>
                    ) : null}
                  </fieldset>
                  <div className="wiz-two">
                    <div>
                      <Label htmlFor="hashtags">Hashtags</Label>
                      <Input id="hashtags" placeholder="#YourBrand" {...form.register("hashtags")} />
                    </div>
                    <div>
                      <Label htmlFor="mentions">Mentions</Label>
                      <Input id="mentions" placeholder="@yourbrand" {...form.register("mentions")} />
                    </div>
                    <div>
                      <Label htmlFor="startsAt">Starts</Label>
                      <Input id="startsAt" type="date" {...form.register("startsAt")} />
                    </div>
                    <div>
                      <Label htmlFor="endsAt">Ends</Label>
                      <Input id="endsAt" type="date" aria-invalid={Boolean(errors.endsAt)} {...form.register("endsAt")} />
                      <FieldError message={errors.endsAt?.message} />
                    </div>
                  </div>
                  <label className="switch-row">
                    <span className="os-titletip">
                      Approve drafts before posting
                      <InfoTip label="Creators send you a private draft first. They publish only after you approve it." />
                    </span>
                    <input type="checkbox" className="os-switch" {...form.register("requiresDraftReview")} />
                  </label>
                </>
              ) : null}

              {step === 4 ? (
                <>
                  <p className="wiz-help">Drive folders, Notion briefs, logos, reference videos. Optional.</p>
                  <ul className="rows rows-resources">
                    {resources.map((resource, index) => {
                      const meta = RESOURCE_META[inferKind(resource.url)] ?? RESOURCE_META.LINK!;
                      return (
                        <li key={index}>
                          <span className="res-icon" aria-hidden>
                            <meta.icon size={15} strokeWidth={1.75} />
                          </span>
                          <div className="rows-fields">
                            <Input aria-label={`Resource ${index + 1} title`} placeholder="Creative brief" aria-invalid={Boolean(errors.resources?.[index]?.title)} {...form.register(`resources.${index}.title` as const)} />
                            <Input aria-label={`Resource ${index + 1} link`} placeholder="https://drive.google.com/…" inputMode="url" aria-invalid={Boolean(errors.resources?.[index]?.url)} {...form.register(`resources.${index}.url` as const)} />
                            <FieldError message={errors.resources?.[index]?.title?.message ?? errors.resources?.[index]?.url?.message} />
                          </div>
                          <Tip label={resource.membersOnly ? "Only creators who joined can open it" : "Anyone can open it"}>
                            <button
                              type="button"
                              className="row-remove"
                              aria-pressed={resource.membersOnly}
                              aria-label={resource.membersOnly ? "Members only. Make public" : "Public. Make members only"}
                              onClick={() => form.setValue(`resources.${index}.membersOnly` as const, !resource.membersOnly, { shouldDirty: true })}
                            >
                              {resource.membersOnly ? <Lock size={14} aria-hidden /> : <Unlock size={14} aria-hidden />}
                            </button>
                          </Tip>
                          <Tip label="Remove">
                            <button type="button" className="row-remove" aria-label={`Remove resource ${index + 1}`} onClick={() => form.setValue("resources", resources.filter((__, position) => position !== index), { shouldDirty: true })}>
                              <Trash2 size={14} aria-hidden />
                            </button>
                          </Tip>
                        </li>
                      );
                    })}
                  </ul>
                  {resources.length < 12 ? (
                    <button type="button" className="row-add row-add-wide" onClick={() => form.setValue("resources", [...resources, { title: "", url: "", membersOnly: true }], { shouldDirty: true })}>
                      <Link2 size={14} aria-hidden /> Add a link
                    </button>
                  ) : null}
                </>
              ) : null}

              {step === 5 ? (
                <>
                  <dl className="review">
                    <ReviewRow label="Name" value={values.title} onEdit={() => void go(0)} />
                    <ReviewRow label="Category" value={values.category} onEdit={() => void go(0)} />
                    <ReviewRow label="Content" value={CONTENT_TYPES.find((type) => type.value === values.contentType)?.label ?? ""} onEdit={() => void go(1)} />
                    <ReviewRow label="Platforms" value={(values.platforms ?? []).map((platform) => PLATFORM_NAMES[platform]).join(", ")} onEdit={() => void go(1)} />
                    <ReviewRow label="Rate" value={rateMinor ? `${rupees(rateMinor)} per 1,000 verified views` : ""} onEdit={() => void go(2)} />
                    <ReviewRow
                      label="Per post"
                      value={`${minPayout !== null ? rupees(minPayout) : "—"} minimum · ${capMinor ? rupees(capMinor) : "no"} maximum`}
                      onEdit={() => void go(2)}
                    />
                    <ReviewRow label="Budget" value={budgetMinor ? rupees(budgetMinor) : ""} onEdit={() => void go(2)} />
                    <ReviewRow label="Runs" value={`${formatDate(values.startsAt)} to ${formatDate(values.endsAt)}`} onEdit={() => void go(3)} />
                    <ReviewRow label="Resources" value={resources.length ? `${resources.length} linked` : "None"} onEdit={() => void go(4)} />
                  </dl>
                  <p className="wiz-note">
                    Rates and limits are frozen when you publish. Zesk reviews the brief, then you fund it. Nothing is charged now.
                  </p>
                </>
              ) : null}

              {serverError ? (
                <p role="alert" className="wiz-error">
                  {serverError}
                </p>
              ) : null}
            </div>

            <footer className="wiz-foot">
              {step === 0 ? (
                <Button asChild variant="ghost" size="sm">
                  <Link href="/brand">Cancel</Link>
                </Button>
              ) : (
                <Button type="button" variant="ghost" size="sm" onClick={() => void go(step - 1)}>
                  <ArrowLeft aria-hidden /> Back
                </Button>
              )}
              <span className="wiz-count tabular-nums">
                {step + 1} of {STEPS.length}
              </span>
              {step < STEPS.length - 1 ? (
                <Button type="submit" variant="primary" size="sm">
                  Continue <ArrowRight aria-hidden />
                </Button>
              ) : (
                <Button type="submit" variant="primary" size="sm" disabled={create.isPending}>
                  {create.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
                  Publish
                </Button>
              )}
            </footer>
          </form>
        </div>

        <aside className="wiz-preview" aria-label="How creators will see it">
          <p className="wiz-preview-label os-titletip">
            Preview
            <InfoTip label="Exactly the card creators see on Discover. It updates as you type." />
          </p>
          <div className="wiz-preview-card">
            <CampaignCard campaign={preview} className="pointer-events-none" headingLevel={3} />
          </div>
          <dl className="wiz-preview-facts">
            <div>
              <dt>Min per post</dt>
              <dd className="tabular-nums">{minPayout !== null ? rupeesCompact(minPayout) : "—"}</dd>
            </div>
            <div>
              <dt>Max per post</dt>
              <dd className="tabular-nums">{capMinor ? rupeesCompact(capMinor) : "No cap"}</dd>
            </div>
            <div>
              <dt>Budget</dt>
              <dd className="tabular-nums">{budgetMinor ? rupeesCompact(budgetMinor) : "—"}</dd>
            </div>
          </dl>
        </aside>
      </div>

      <Dialog open={confirming} onOpenChange={(open) => (create.isPending ? undefined : setConfirming(open))}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Publish this campaign?</DialogTitle>
          <DialogDescription>
            The rate and limits are frozen from here. After Zesk approves it you will be asked to pay{" "}
            <b className="tabular-nums text-ink">{budgetMinor && feeMinor !== null ? rupees(budgetMinor + feeMinor) : "the funding amount"}</b> to take it live.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" disabled={create.isPending} onClick={() => setConfirming(false)}>
              Not yet
            </Button>
            <Button type="button" variant="primary" size="sm" disabled={create.isPending} onClick={() => create.mutate(form.getValues())}>
              {create.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
              {create.isPending ? "Publishing…" : "Publish"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function inferKind(url: string): string {
  try {
    const host = new URL(url).hostname;
    if (/drive\.google\.com|docs\.google\.com/.test(host)) return "DRIVE";
    if (/notion\.(so|site)/.test(host)) return "NOTION";
    if (/dropbox\.com/.test(host)) return "DROPBOX";
    if (/youtube\.com|youtu\.be|vimeo\.com/.test(host)) return "VIDEO";
  } catch {
    /* Not a URL yet. */
  }
  return "LINK";
}

function MoneyField({
  id,
  label,
  tip,
  error,
  register,
  optional = false,
}: {
  id: string;
  label: string;
  tip: string;
  error: string | undefined;
  register: React.InputHTMLAttributes<HTMLInputElement>;
  optional?: boolean;
}) {
  return (
    <div>
      <Label htmlFor={id} className="os-titletip">
        {label}
        <InfoTip label={tip} />
      </Label>
      <div className="money-input" data-invalid={Boolean(error) || undefined}>
        <span aria-hidden>₹</span>
        <input id={id} inputMode="decimal" autoComplete="off" placeholder={optional ? "No cap" : "0"} aria-invalid={Boolean(error)} {...register} />
      </div>
      <FieldError message={error} />
    </div>
  );
}

function ReviewRow({ label, value, onEdit }: { label: string; value: string | undefined; onEdit: () => void }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value || "—"}</dd>
      <button type="button" onClick={onEdit} aria-label={`Edit ${label.toLowerCase()}`}>
        Edit
      </button>
    </div>
  );
}

/** Cover artwork: drop a file, pick one, or keep the generated poster. Uploads go to the API, which checks the bytes. */
function CoverField({ value, onChange }: { value: string | null; onChange: (url: string | null) => void }) {
  const [state, setState] = React.useState<"idle" | "over" | "uploading">("idle");
  const [error, setError] = React.useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Use a PNG, JPG or WebP image.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError("That image is over 4 MB.");
      return;
    }
    setState("uploading");
    try {
      const response = await fetch("/api/v1/uploads/cover", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": file.type, "x-csrf-token": getCookie("clipx_csrf") ?? "" },
        body: file,
      });
      const payload = (await response.json()) as { success: boolean; data?: { url: string }; error?: { message: string } };
      if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? "Upload failed.");
      onChange(payload.data.url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Upload failed. Try again.");
    } finally {
      setState("idle");
    }
  };

  return (
    <div>
      <Label className="os-titletip">
        Cover
        <InfoTip label="Optional. Without one, Zesk draws a poster for your category. PNG, JPG or WebP up to 4 MB." />
      </Label>
      <div
        className={cn("drop", value && "drop-filled")}
        data-state={state}
        onDragOver={(event) => {
          event.preventDefault();
          setState((current) => (current === "uploading" ? current : "over"));
        }}
        onDragLeave={() => setState((current) => (current === "over" ? "idle" : current))}
        onDrop={(event) => {
          event.preventDefault();
          void upload(event.dataTransfer.files[0]);
        }}
      >
        {value ? <img src={value} alt="" /> : null}
        <button type="button" className="drop-pick" onClick={() => input.current?.click()} disabled={state === "uploading"}>
          {state === "uploading" ? <Loader2 size={16} aria-hidden className="animate-spin" /> : <ImagePlus size={16} aria-hidden />}
          {state === "uploading" ? "Uploading…" : value ? "Replace" : "Drop an image or choose a file"}
        </button>
        {value ? (
          <button type="button" className="drop-clear" onClick={() => onChange(null)}>
            Remove
          </button>
        ) : null}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} onChange={(event) => void upload(event.target.files?.[0])} />
      </div>
      {error ? (
        <p role="alert" className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
