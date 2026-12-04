"use client";

import { NativeSelect } from "@/components/os/select";
import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  INQUIRY_INTERESTS,
  INQUIRY_RANGES,
  INQUIRY_TIMELINES,
  INQUIRY_YES_NO,
  inquirySchema,
  type InquiryInput,
} from "@clipx/contracts/schemas";
import { api, ApiError } from "@/lib/api";

type Audience = "BRAND" | "AGENCY";
type FieldName = keyof InquiryInput;

const INTEREST_LABEL: Record<(typeof INQUIRY_INTERESTS)[number], string> = {
  CLIPPING: "Clipping",
  ORGANIC_UGC: "Organic UGC",
  BOTH: "Both",
  NOT_SURE: "Not sure yet",
};

/**
 * The call and demo request form.
 *
 * - Validates in the browser with the same schema the API uses, then again on the server.
 * - Keeps every entry when validation or the network fails.
 * - Sends one key for the life of the form, so a retry or double click cannot create two requests.
 * - Confirms only that the request was saved. It never claims a meeting is booked.
 */
export function InquiryForm({ audience }: { audience: Audience }) {
  const [submissionKey] = React.useState(() => crypto.randomUUID());
  const [saved, setSaved] = React.useState<string | null>(null);
  const [failure, setFailure] = React.useState<string | null>(null);
  const done = React.useRef<HTMLHeadingElement | null>(null);

  const form = useForm<InquiryInput>({
    resolver: zodResolver(inquirySchema),
    mode: "onBlur",
    defaultValues: {
      audience,
      submissionKey,
      name: "",
      email: "",
      phone: "",
      companyName: "",
      website: "",
      businessType: "",
      industry: "",
      mainGoal: "",
      referralSource: "",
      campaignInterest: "NOT_SURE",
      exampleUrl: "",
      notes: "",
    },
  });
  const { errors, isSubmitting } = form.formState;

  React.useEffect(() => {
    if (saved) done.current?.focus();
  }, [saved]);

  const onSubmit = form.handleSubmit(async (values) => {
    setFailure(null);
    try {
      const result = await api<{ inquiry: { id: string } }>("/inquiries", {
        method: "POST",
        body: JSON.stringify(values),
      });
      setSaved(result.inquiry.id);
    } catch (error) {
      if (error instanceof ApiError && Array.isArray(error.details)) {
        for (const issue of error.details as Array<{ path: string; message: string }>) {
          form.setError(issue.path as FieldName, { message: issue.message });
        }
        setFailure("Some answers need another look. They are marked below.");
        return;
      }
      setFailure(
        error instanceof ApiError && error.status === 429
          ? "Too many requests from this network. Wait a few minutes and send it again."
          : "The request did not go through. Your answers are still here. Send it again.",
      );
    }
  });

  if (saved) {
    return (
      <div className="inquiry-done" role="status">
        <h2 ref={done} tabIndex={-1}>
          Your request is saved.
        </h2>
        <p>
          Someone from Zesk will reply to the email you gave to arrange a time. No meeting is booked yet.
        </p>
        <p className="inquiry-ref">Reference {saved.slice(-8).toUpperCase()}</p>
        <div className="hero-actions">
          <Link className="z-btn z-btn-red" href={audience === "BRAND" ? "/register?role=brand" : "/pricing"}>
            {audience === "BRAND" ? "Start a campaign draft" : "Read pricing"}
          </Link>
          <Link className="z-btn z-btn-outline" href="/discover">
            Browse campaigns
          </Link>
        </div>
      </div>
    );
  }

  const text = (
    name: FieldName,
    label: string,
    options: { type?: string; autoComplete?: string; inputMode?: "tel" | "url" | "email"; hint?: string; optional?: boolean } = {},
  ) => {
    const message = errors[name]?.message as string | undefined;
    return (
      <label className="inquiry-field">
        <span>
          {label}
          {options.optional ? <em> (optional)</em> : null}
        </span>
        <input
          className="app-input"
          type={options.type ?? "text"}
          autoComplete={options.autoComplete}
          inputMode={options.inputMode}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? `${name}-error` : options.hint ? `${name}-hint` : undefined}
          {...form.register(name)}
        />
        {options.hint && !message ? <small id={`${name}-hint`}>{options.hint}</small> : null}
        {message ? (
          <small id={`${name}-error`} className="inquiry-error" role="alert">
            {message}
          </small>
        ) : null}
      </label>
    );
  };

  const select = (name: FieldName, label: string, choices: readonly string[], labels?: Record<string, string>) => (
    <label className="inquiry-field">
      <span>
        {label}
        {name === "campaignInterest" ? null : <em> (optional)</em>}
      </span>
      <NativeSelect
        className="app-input"
        {...form.register(name, { setValueAs: (value: string) => (value === "" ? undefined : value) })}
      >
        {name === "campaignInterest" ? null : <option value="">Choose one</option>}
        {choices.map((choice) => (
          <option key={choice} value={choice}>
            {labels?.[choice] ?? choice}
          </option>
        ))}
      </NativeSelect>
    </label>
  );

  return (
    <form className="inquiry" onSubmit={onSubmit} noValidate>
      {failure ? (
        <p className="inquiry-alert" role="alert">
          {failure}
        </p>
      ) : null}

      <fieldset>
        <legend>About you</legend>
        <div className="inquiry-grid">
          {text("name", "Your name", { autoComplete: "name" })}
          {text("email", "Work email", { type: "email", autoComplete: "email", inputMode: "email" })}
          {text("phone", "Phone", { type: "tel", autoComplete: "tel", inputMode: "tel", optional: true })}
        </div>
      </fieldset>

      <fieldset>
        <legend>{audience === "AGENCY" ? "About your agency" : "About your business"}</legend>
        <div className="inquiry-grid">
          {text("companyName", audience === "AGENCY" ? "Agency name" : "Brand or company", { autoComplete: "organization" })}
          {text("website", "Website", { autoComplete: "url", inputMode: "url", optional: true, hint: "For example, example.com" })}
          {text("businessType", "Type of business", { optional: true, hint: "For example, D2C brand, studio, app" })}
          {text("industry", "Industry", { optional: true })}
          {select("monthlyRevenueRange", "Monthly revenue", INQUIRY_RANGES)}
          {select("monthlyBudgetRange", "Monthly marketing or creator budget", INQUIRY_RANGES)}
          {audience === "AGENCY"
            ? select("clientCampaignSpend", "What clients have spent on creator campaigns so far", INQUIRY_RANGES)
            : null}
          {text("referralSource", "How did you hear about Zesk?", { optional: true })}
        </div>
      </fieldset>

      <fieldset>
        <legend>About the campaign</legend>
        <div className="inquiry-grid">
          {select("campaignInterest", "Which kind of campaign?", INQUIRY_INTERESTS, INTEREST_LABEL)}
          {select("launchTimeline", "When do you want to launch?", INQUIRY_TIMELINES)}
          {select("hasContent", "Do you already have footage or content?", INQUIRY_YES_NO)}
          {select("ranSimilarCampaigns", "Have you run campaigns like this before?", INQUIRY_YES_NO)}
          {text("exampleUrl", "A campaign or post you like", { inputMode: "url", optional: true, hint: "A full link starting with https://" })}
        </div>
        <label className="inquiry-field">
          <span>
            Main goal<em> (optional)</em>
          </span>
          <input className="app-input" type="text" {...form.register("mainGoal")} />
        </label>
        <label className="inquiry-field">
          <span>
            Anything we should know before the call<em> (optional)</em>
          </span>
          <textarea className="app-input" rows={4} {...form.register("notes")} />
        </label>
      </fieldset>

      <div className="inquiry-submit">
        <button type="submit" className="z-btn z-btn-red" disabled={isSubmitting} aria-busy={isSubmitting}>
          {isSubmitting ? "Sending…" : audience === "AGENCY" ? "Request a demo" : "Request a call"}
        </button>
        <p>We use these answers to prepare for the call. Money questions are optional.</p>
      </div>
    </form>
  );
}
