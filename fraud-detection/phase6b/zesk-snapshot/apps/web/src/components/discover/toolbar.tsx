"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import { Listbox } from "@/components/os/select";
import { PLATFORM_NAMES, PlatformIcon } from "@/components/os/platform-icon";
import { Tip } from "@/components/os/tooltip";
import { CLOSING, MAX_MIN_VIEWS, MIN_RATES, SORTS } from "@/lib/discover-query";
import { cn } from "@/lib/utils";

const ANY = "__any";

/**
 * Search, category, platform and sort for Discover. State lives in the URL, so a
 * filtered view can be shared, refreshed and returned to with Back.
 */
export function DiscoverToolbar({
  categories,
  platforms,
  total,
}: {
  categories: Array<{ name: string; count: number }>;
  platforms: Array<{ platform: string; count: number }>;
  total: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = React.useTransition();
  const [text, setText] = React.useState(params.get("search") ?? "");
  const inputRef = React.useRef<HTMLInputElement>(null);

  // The query the toolbar is heading for. Changes build on this, not on the render-time
  // snapshot, so two quick changes (or a pending navigation) never undo each other.
  const intended = React.useRef(params.toString());
  React.useEffect(() => {
    if (!pending) intended.current = params.toString();
  }, [params, pending]);

  const apply = React.useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(intended.current);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === "" || value === ANY) next.delete(key);
        else next.set(key, value);
      }
      const query = next.toString();
      intended.current = query;
      startTransition(() => router.replace(`${pathname}${query ? `?${query}` : ""}`, { scroll: false }));
    },
    [pathname, router],
  );

  // Search waits for a pause in typing before it touches the URL.
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const current = new URLSearchParams(intended.current).get("search") ?? "";
      if (text.trim() !== current) apply({ search: text.trim() || null });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [text, apply]);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (event.key === "/" && !typing) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const category = params.get("category");
  const platform = params.get("platform");
  const extra = ["minRateMinor", "minimumViewsAtMost", "closingWithinDays"].filter((key) => params.get(key)).length;
  const anyFilter = Boolean(category || platform || extra || params.get("search") || params.get("sort"));

  return (
    <div className="dtool" data-pending={pending || undefined}>
      <div className="dtool-row">
        <label className="dtool-search">
          <Search size={14} aria-hidden />
          <input
            ref={inputRef}
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={`Search ${total.toLocaleString("en-IN")} campaigns`}
            aria-label="Search campaigns"
            enterKeyHint="search"
          />
          {text ? (
            <button type="button" aria-label="Clear search" onClick={() => setText("")}>
              <X size={13} aria-hidden />
            </button>
          ) : (
            <kbd aria-hidden>/</kbd>
          )}
        </label>

        <div className="dtool-platforms" role="group" aria-label="Platform">
          {platforms.map((entry) => (
            <Tip key={entry.platform} label={`${PLATFORM_NAMES[entry.platform] ?? entry.platform} · ${entry.count}`} side="bottom">
              <button
                type="button"
                className="dtool-plat"
                aria-pressed={platform === entry.platform}
                aria-label={PLATFORM_NAMES[entry.platform] ?? entry.platform}
                onClick={() => apply({ platform: platform === entry.platform ? null : entry.platform })}
              >
                <PlatformIcon platform={entry.platform} size={15} />
              </button>
            </Tip>
          ))}
        </div>

        <Popover.Root>
          <Popover.Trigger asChild>
            <button type="button" className="dtool-filter" aria-label={`Filters${extra ? `, ${extra} active` : ""}`}>
              <SlidersHorizontal size={14} aria-hidden />
              <span>Filters</span>
              {extra ? <span className="os-seg-count">{extra}</span> : null}
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content align="end" sideOffset={6} collisionPadding={10} className="os-pop dtool-pop">
              <FilterField label="Rate">
                <Listbox
                  size="sm"
                  aria-label="Minimum rate"
                  value={params.get("minRateMinor") ?? ANY}
                  onValueChange={(value) => apply({ minRateMinor: value })}
                  options={[{ value: ANY, label: "Any rate" }, ...MIN_RATES.map(([value, label]) => ({ value, label }))]}
                />
              </FilterField>
              <FilterField label="Qualifies at">
                <Listbox
                  size="sm"
                  aria-label="Qualifying views"
                  value={params.get("minimumViewsAtMost") ?? ANY}
                  onValueChange={(value) => apply({ minimumViewsAtMost: value })}
                  options={[{ value: ANY, label: "Any view count" }, ...MAX_MIN_VIEWS.map(([value, label]) => ({ value, label }))]}
                />
              </FilterField>
              <FilterField label="Closing">
                <Listbox
                  size="sm"
                  aria-label="Closing date"
                  value={params.get("closingWithinDays") ?? ANY}
                  onValueChange={(value) => apply({ closingWithinDays: value })}
                  options={[{ value: ANY, label: "Any time" }, ...CLOSING.map(([value, label]) => ({ value, label }))]}
                />
              </FilterField>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>

        <Listbox
          size="sm"
          className="dtool-sort"
          aria-label="Sort campaigns"
          value={params.get("sort") ?? ANY}
          onValueChange={(value) => apply({ sort: value })}
          options={SORTS.map(([value, label]) => ({ value: value || ANY, label }))}
        />
      </div>

      <nav className="dtool-cats" aria-label="Categories">
        <button type="button" className="dtool-cat" aria-pressed={!category} onClick={() => apply({ category: null })}>
          All
        </button>
        {categories.map((entry) => (
          <button
            key={entry.name}
            type="button"
            className="dtool-cat"
            aria-pressed={category === entry.name}
            onClick={() => apply({ category: category === entry.name ? null : entry.name })}
          >
            {entry.name}
            <span>{entry.count}</span>
          </button>
        ))}
        {anyFilter ? (
          <button
            type="button"
            className={cn("dtool-cat dtool-reset")}
            onClick={() => {
              setText("");
              intended.current = "";
              startTransition(() => router.replace(pathname, { scroll: false }));
            }}
          >
            <X size={12} aria-hidden />
            Reset
          </button>
        ) : null}
      </nav>
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="dtool-field">
      <span>{label}</span>
      {children}
    </div>
  );
}
