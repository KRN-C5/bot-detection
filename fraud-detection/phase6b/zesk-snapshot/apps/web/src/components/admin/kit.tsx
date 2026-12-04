"use client";

import * as React from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2, MoreHorizontal, Search, X } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AppShell } from "@/components/app-shell";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/dialog";
import { ActionMenu, type MenuAction } from "@/components/os/menu";
import { Segmented } from "@/components/os/segmented";
import { useAuth } from "@/components/providers";
import { Button, Label, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

/** True when the signed-in operator holds the permission. The server checks again on every call. */
export function useCan() {
  const { user } = useAuth();
  return React.useCallback(
    (permission: string) => Boolean(user && (user.permissions.includes("*") || user.permissions.includes(permission))),
    [user],
  );
}

/** Page frame for a console module: role guard, permission guard, title, actions. */
export function AdminPage({
  title,
  tip,
  permission,
  actions,
  children,
}: {
  title: string;
  tip?: string;
  permission?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const can = useCan();
  const { user } = useAuth();
  const allowed = !permission || can(permission);
  return (
    <AppShell section="admin" title={title} {...(tip ? { subtitle: tip } : {})} actions={allowed ? actions : undefined}>
      {user && !allowed ? (
        <div className="empty2" role="status">
          <p className="empty2-title">Your role does not include this area</p>
          <p>Ask a Super Admin to add it to your role.</p>
          <Link href="/admin" className="cgrid-more">
            Back to overview
          </Link>
        </div>
      ) : (
        children
      )}
    </AppShell>
  );
}

export interface ListState {
  q: string;
  status: string;
  page: number;
}

/** Server-paged list with search and a status filter. Typing is debounced; pages keep the old rows while loading. */
export function useAdminList<T>(path: string, key: string, pageSize = 25, enabled = true) {
  const [state, setState] = React.useState<ListState>({ q: "", status: "", page: 0 });
  const [text, setText] = React.useState("");
  React.useEffect(() => {
    const timer = window.setTimeout(() => setState((current) => (current.q === text.trim() ? current : { ...current, q: text.trim(), page: 0 })), 260);
    return () => window.clearTimeout(timer);
  }, [text]);

  const params = new URLSearchParams({ limit: String(pageSize), offset: String(state.page * pageSize) });
  if (state.q) params.set("q", state.q);
  if (state.status) params.set("status", state.status);
  const query = useQuery({
    queryKey: ["admin", key, state],
    queryFn: () => api<{ items: T[]; total: number; counts?: Record<string, number> }>(`${path}?${params.toString()}`),
    placeholderData: keepPreviousData,
    enabled,
  });
  return {
    query,
    text,
    setText,
    status: state.status,
    setStatus: (status: string) => setState((current) => ({ ...current, status, page: 0 })),
    page: state.page,
    setPage: (page: number) => setState((current) => ({ ...current, page })),
    pageSize,
    items: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    counts: query.data?.counts ?? {},
  };
}

export function Toolbar({
  search,
  onSearch,
  placeholder = "Search",
  filter,
  children,
}: {
  search?: string;
  onSearch?: (value: string) => void;
  placeholder?: string;
  filter?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="atool">
      {onSearch ? (
        <label className="dtool-search atool-search">
          <Search size={14} aria-hidden />
          <input type="search" value={search ?? ""} onChange={(event) => onSearch(event.target.value)} placeholder={placeholder} aria-label={placeholder} />
          {search ? (
            <button type="button" aria-label="Clear search" onClick={() => onSearch("")}>
              <X size={13} aria-hidden />
            </button>
          ) : null}
        </label>
      ) : null}
      {filter}
      {children ? <div className="atool-end">{children}</div> : null}
    </div>
  );
}

export function StatusFilter({ value, onChange, options, counts }: { value: string; onChange: (value: string) => void; options: Array<[string, string]>; counts?: Record<string, number> }) {
  return (
    <Segmented
      size="sm"
      label="Status"
      value={value || "__all"}
      onChange={(next) => onChange(next === "__all" ? "" : next)}
      options={[{ value: "__all", label: "All" }, ...options.map(([key, label]) => ({ value: key, label, ...(counts?.[key] ? { count: counts[key]! } : {}) }))]}
    />
  );
}

export interface Column<T> {
  key: string;
  head: string;
  cell: (row: T) => React.ReactNode;
  align?: "right";
  /** Hidden below 720px. The first column and the actions column always show. */
  wide?: boolean;
  width?: string;
}

/** Compact management table. Rows open a detail panel when `onOpen` is set; the last column is a contextual menu. */
export function DataTable<T extends { id: string }>({
  rows,
  columns,
  loading,
  error,
  onRetry,
  empty,
  onOpen,
  actions,
  selected,
  label,
}: {
  rows: T[];
  columns: Column<T>[];
  loading: boolean;
  error?: boolean;
  onRetry?: () => void;
  empty: string;
  onOpen?: (row: T) => void;
  actions?: (row: T) => MenuAction[] | null;
  selected?: string | null;
  label: string;
}) {
  if (error) {
    return (
      <div className="empty2" role="alert">
        <p className="empty2-title">This list could not be loaded</p>
        {onRetry ? (
          <button type="button" className="cgrid-more" onClick={onRetry}>
            Try again
          </button>
        ) : null}
      </div>
    );
  }
  if (!loading && rows.length === 0) {
    return (
      <div className="empty2" role="status">
        <p className="empty2-title">{empty}</p>
      </div>
    );
  }
  return (
    <div className="atable-wrap">
      <table className="atable" aria-label={label} aria-busy={loading}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={cn(column.align === "right" && "is-right", column.wide && "is-wide")} style={column.width ? { width: column.width } : undefined}>
                {column.head}
              </th>
            ))}
            {actions ? (
              <th scope="col" className="is-actions">
                <span className="sr-only">Actions</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {loading && rows.length === 0
            ? Array.from({ length: 8 }, (_, index) => (
                <tr key={index} aria-hidden>
                  {columns.map((column) => (
                    <td key={column.key} className={cn(column.wide && "is-wide")}>
                      <span className="skeleton block h-3 rounded" style={{ width: `${40 + ((index * 17 + column.key.length * 11) % 45)}%` }} />
                    </td>
                  ))}
                  {actions ? <td /> : null}
                </tr>
              ))
            : rows.map((row) => {
                const menu = actions?.(row) ?? null;
                return (
                  <tr
                    key={row.id}
                    data-selected={selected === row.id || undefined}
                    data-clickable={onOpen ? "" : undefined}
                    onClick={onOpen ? () => onOpen(row) : undefined}
                  >
                    {columns.map((column, index) => (
                      <td key={column.key} className={cn(column.align === "right" && "is-right", column.wide && "is-wide")}>
                        {index === 0 && onOpen ? (
                          <button type="button" className="atable-open" onClick={(event) => (event.stopPropagation(), onOpen(row))}>
                            {column.cell(row)}
                          </button>
                        ) : (
                          column.cell(row)
                        )}
                      </td>
                    ))}
                    {actions ? (
                      <td className="is-actions" onClick={(event) => event.stopPropagation()}>
                        {menu && menu.length > 0 ? (
                          <ActionMenu
                            label="Row actions"
                            actions={menu}
                            trigger={
                              <button type="button" className="atable-menu" aria-label="Actions">
                                <MoreHorizontal size={15} aria-hidden />
                              </button>
                            }
                          />
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  if (total <= pageSize) return total > 0 ? <p className="apager apager-solo tabular-nums">{total.toLocaleString("en-IN")} total</p> : null;
  const from = page * pageSize + 1;
  const to = Math.min(total, (page + 1) * pageSize);
  return (
    <nav className="apager" aria-label="Pages">
      <span className="tabular-nums">
        {from}–{to} of {total.toLocaleString("en-IN")}
      </span>
      <button type="button" className="shelf2-arrow" style={{ display: "grid" }} aria-label="Previous page" disabled={page === 0} onClick={() => onPage(page - 1)}>
        <ChevronLeft size={15} aria-hidden />
      </button>
      <button type="button" className="shelf2-arrow" style={{ display: "grid" }} aria-label="Next page" disabled={to >= total} onClick={() => onPage(page + 1)}>
        <ChevronRight size={15} aria-hidden />
      </button>
    </nav>
  );
}

/** Detail panel that slides in from the right, over the table. Focus is trapped and returns to the row on close. */
export function Drawer({ open, onClose, title, subtitle, children, footer }: { open: boolean; onClose: () => void; title: string; subtitle?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="adrawer-overlay" />
        <DialogPrimitive.Content className="adrawer" aria-describedby={undefined}>
          <header className="adrawer-head">
            <div className="min-w-0">
              <DialogPrimitive.Title className="adrawer-title">{title}</DialogPrimitive.Title>
              {subtitle ? <div className="adrawer-sub">{subtitle}</div> : null}
            </div>
            <DialogPrimitive.Close className="icon-button" aria-label="Close">
              <X size={16} aria-hidden />
            </DialogPrimitive.Close>
          </header>
          <div className="adrawer-body">{children}</div>
          {footer ? <footer className="adrawer-foot">{footer}</footer> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Confirmation for a consequential action. A reason is recorded in the audit trail when `reason` is set. */
export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  destructive = false,
  reason,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  reason?: { label: string; minLength: number; placeholder?: string } | undefined;
  onConfirm: (reason: string) => Promise<unknown>;
}) {
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) {
      setText("");
      setError(null);
      setBusy(false);
    }
  }, [open]);
  const tooShort = reason ? text.trim().length < reason.minLength : false;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(text.trim());
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "That did not go through. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!next && !busy ? onClose() : undefined)}>
      <DialogContent className="max-w-sm">
        <DialogTitle>{title}</DialogTitle>
        {description ? <DialogDescription>{description}</DialogDescription> : null}
        {reason ? (
          <div className="mt-4">
            <Label htmlFor="confirm-reason">{reason.label}</Label>
            <Textarea id="confirm-reason" rows={3} className="min-h-0" value={text} placeholder={reason.placeholder} onChange={(event) => setText(event.target.value)} />
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="wiz-error mt-3">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant={destructive ? "danger" : "primary"} size="sm" disabled={busy || tooShort} onClick={() => void submit()}>
            {busy ? <Loader2 aria-hidden className="animate-spin" /> : null}
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function Facts({ items }: { items: Array<[string, React.ReactNode]> }) {
  return (
    <dl className="afacts">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const actionLabel = (action: string) => {
  const text = action.toLowerCase().replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export function relativeTime(iso: string): string {
  const seconds = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)}d ago`;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(new Date(iso));
}
