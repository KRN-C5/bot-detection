"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

/**
 * Sign in with Google, using Google Identity Services.
 *
 * Google draws the live button itself (inside its own frame), which is what keeps it within
 * Google's branding rules. This component only gives it a place, a width, a theme and a nonce.
 * The result is an ID token that goes straight to the API; nothing is decided in the browser.
 */

export interface AuthConfig {
  google: { enabled: boolean; clientId: string | null; explainWhenDisabled: boolean };
  demo: { password: string; accounts: Array<{ role: string; email: string }> } | null;
}

export type GooglePurpose = "SIGN_IN" | "SIGN_UP" | "LINK" | "REAUTH";
type ButtonText = "continue_with" | "signin_with" | "signup_with";

interface GoogleAccountsId {
  initialize(options: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    nonce: string;
    ux_mode: "popup";
    auto_select: boolean;
    itp_support: boolean;
  }): void;
  renderButton(
    element: HTMLElement,
    options: {
      type: "standard";
      theme: "outline" | "filled_black";
      size: "large";
      text: ButtonText;
      shape: "rectangular";
      logo_alignment: "left";
      width: number;
    },
  ): void;
  cancel(): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleAccountsId } };
  }
}

const SCRIPT_SRC = "https://accounts.google.com/gsi/client";
/** The server keeps a challenge for ten minutes. Ask for a new one a little sooner. */
const CHALLENGE_REFRESH_MS = 8 * 60_000;

let scriptPromise: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error("Google script failed to load"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export function useAuthConfig() {
  return useQuery({
    queryKey: ["auth-config"],
    queryFn: () => api<AuthConfig>("/auth/config"),
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

/** Follows the page theme: an explicit choice on <html data-theme>, otherwise the device setting. */
function usePageTheme(): "light" | "dark" {
  const read = React.useCallback((): "light" | "dark" => {
    if (typeof document === "undefined") return "light";
    const chosen = document.documentElement.dataset["theme"];
    if (chosen === "dark" || chosen === "light") return chosen;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }, []);
  const [theme, setTheme] = React.useState<"light" | "dark">("light");

  React.useEffect(() => {
    const update = () => setTheme(read());
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", update);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", update);
    };
  }, [read]);

  return theme;
}

/** Google's own "G", in Google's colours, as its branding rules require. The one mark here that is not a Zesk glyph. */
export function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden focusable="false">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.96 10.71A5.41 5.41 0 0 1 3.68 9c0-.6.1-1.17.28-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.04l3-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z" />
    </svg>
  );
}

const LABELS: Record<ButtonText, string> = {
  continue_with: "Continue with Google",
  signin_with: "Sign in with Google",
  signup_with: "Sign up with Google",
};

interface GoogleButtonProps {
  purpose: GooglePurpose;
  text?: ButtonText;
  /** Receives Google's signed ID token. The caller sends it to the API. */
  onCredential: (credential: string) => void;
  /** Change this to throw away the current challenge and start a new one (after any attempt). */
  attempt?: number;
  /** True while the caller is talking to the API. The button is covered so it cannot be pressed twice. */
  busy?: boolean;
}

export function GoogleButton({ purpose, text = "continue_with", onCredential, attempt = 0, busy = false }: GoogleButtonProps) {
  const config = useAuthConfig();
  const theme = usePageTheme();
  const frame = React.useRef<HTMLDivElement>(null);
  const slot = React.useRef<HTMLDivElement>(null);
  const handler = React.useRef(onCredential);
  handler.current = onCredential;
  const [width, setWidth] = React.useState(0);
  const [state, setState] = React.useState<"loading" | "ready" | "failed">("loading");
  const [tick, setTick] = React.useState(0);

  const clientId = config.data?.google.enabled ? config.data.google.clientId : null;

  React.useEffect(() => {
    const element = frame.current;
    if (!element) return;
    // Google accepts 200 to 400 pixels. Rounded so sub-pixel layout changes do not redraw the button.
    const measure = () => setWidth(Math.max(200, Math.min(400, Math.floor(element.clientWidth))));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [clientId]);

  React.useEffect(() => {
    if (!clientId) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), CHALLENGE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [clientId]);

  React.useEffect(() => {
    if (!clientId || width === 0) return;
    let cancelled = false;
    setState("loading");

    (async () => {
      try {
        const [challenge] = await Promise.all([
          api<{ nonce: string }>("/auth/google/challenge", { method: "POST", body: JSON.stringify({ purpose }) }),
          loadScript(),
        ]);
        const target = slot.current;
        const google = window.google?.accounts.id;
        if (cancelled || !target || !google) return;
        google.initialize({
          client_id: clientId,
          nonce: challenge.nonce,
          ux_mode: "popup",
          auto_select: false,
          itp_support: true,
          callback: (response) => {
            if (response.credential) handler.current(response.credential);
          },
        });
        target.replaceChildren();
        google.renderButton(target, {
          type: "standard",
          theme: theme === "dark" ? "filled_black" : "outline",
          size: "large",
          text,
          shape: "rectangular",
          logo_alignment: "left",
          width,
        });
        setState("ready");
      } catch {
        if (!cancelled) setState("failed");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [clientId, purpose, text, theme, width, attempt, tick]);

  if (config.isPending) {
    return <div className="google-slot" data-state="loading" role="status" aria-label="Loading sign-in options" />;
  }

  if (!clientId) {
    // Production hides what it cannot offer. Elsewhere, say plainly why the button is inert.
    if (!config.data?.google.explainWhenDisabled) return null;
    return (
      <div className="google-block">
        <button type="button" className="google-fallback" disabled aria-describedby="google-unavailable">
          <GoogleMark />
          <span>{LABELS[text]}</span>
        </button>
        <p id="google-unavailable" className="google-note">
          Google sign-in is not configured in this environment.
        </p>
      </div>
    );
  }

  return (
    <div className="google-block">
      <div ref={frame} className="google-slot" data-state={busy ? "busy" : state} aria-busy={busy || state === "loading"}>
        <div ref={slot} className="google-slot-button" />
        {busy ? (
          <span className="google-slot-cover" role="status">
            <span className="google-spinner" aria-hidden />
            Checking with Google
          </span>
        ) : null}
      </div>
      {state === "failed" ? (
        <p className="google-note" role="alert">
          Google sign-in could not load.{" "}
          <button type="button" className="google-retry" onClick={() => setTick((value) => value + 1)}>
            Try again
          </button>
        </p>
      ) : null}
    </div>
  );
}
