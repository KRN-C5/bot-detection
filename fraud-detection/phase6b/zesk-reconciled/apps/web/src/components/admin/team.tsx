"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, Copy, Crown, History, Loader2, Minus, Plus, RotateCcw, Send, Trash2, UserCog, UserPlus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/dialog";
import type { MenuAction } from "@/components/os/menu";
import { Listbox } from "@/components/os/select";
import { Segmented } from "@/components/os/segmented";
import { InfoTip, Tip } from "@/components/os/tooltip";
import { useToast } from "@/components/providers";
import { Button, FieldError, Input, Label, StatusBadge } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { formatDate, initials } from "@/lib/utils";
import { actionLabel, AdminPage, ConfirmDialog, DataTable, Drawer, relativeTime, useCan, type Column } from "./kit";

interface Area {
  key: string;
  label: string;
  description: string;
  actions: Record<string, string>;
}
interface Catalog {
  actions: string[];
  areas: Area[];
  grantable: string[];
}
interface Role {
  id: string;
  key: string;
  name: string;
  description: string;
  isSystem: boolean;
  isOwnerRole: boolean;
  permissions: string[];
  memberCount: number;
}
interface Member {
  id: string;
  email: string;
  displayName: string;
  status: string;
  isOwner: boolean;
  isSelf: boolean;
  roles: Array<{ id: string; name: string; isSystem: boolean }>;
  lastActiveAt: string | null;
  joinedAt: string;
}
interface Invitation {
  id: string;
  email: string;
  role: { id: string; name: string };
  status: string;
  expiresAt: string;
  sentAt: string;
  sendCount: number;
}
interface InviteResult {
  invitationId: string;
  email: string;
  inviteUrl: string;
  expiresInDays: number;
}

const send = (path: string, method: string, body?: unknown) => api(path, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

/**
 * The permission matrix: one row per area, one column per action. A cell that means
 * nothing for an area shows a dash. Cells the operator cannot grant are disabled, and
 * the server refuses them regardless.
 */
function PermissionMatrix({
  catalog,
  value,
  onChange,
  readOnly = false,
}: {
  catalog: Catalog;
  value: Set<string>;
  onChange?: (next: Set<string>) => void;
  readOnly?: boolean;
}) {
  const grantable = React.useMemo(() => new Set(catalog.grantable), [catalog.grantable]);
  const toggle = (key: string) => {
    if (!onChange) return;
    const next = new Set(value);
    if (next.has(key)) next.delete(key);
    else {
      next.add(key);
      // Any other permission in an area implies being able to see it.
      const view = `${key.split(":")[0]}:view`;
      if (grantable.has(view)) next.add(view);
    }
    onChange(next);
  };
  const toggleRow = (area: Area) => {
    if (!onChange) return;
    const keys = Object.keys(area.actions).map((action) => `${area.key}:${action}`).filter((key) => grantable.has(key));
    const allOn = keys.every((key) => value.has(key));
    const next = new Set(value);
    for (const key of keys) (allOn ? next.delete(key) : next.add(key));
    onChange(next);
  };

  return (
    <div className="matrix-wrap">
      <table className="matrix">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Area</span>
            </th>
            {catalog.actions.map((action) => (
              <th key={action} scope="col">
                {action}
              </th>
            ))}
            {readOnly ? null : (
              <th scope="col">
                <span className="sr-only">Whole row</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {catalog.areas.map((area) => (
            <tr key={area.key}>
              <th scope="row">
                <span className="os-titletip">
                  {area.label}
                  <InfoTip label={area.description} size={12} />
                </span>
              </th>
              {catalog.actions.map((action) => {
                const key = `${area.key}:${action}`;
                const meaning = area.actions[action];
                if (!meaning) {
                  return (
                    <td key={action} aria-hidden>
                      <Minus size={11} className="matrix-none inline" />
                    </td>
                  );
                }
                const checked = value.has(key);
                const locked = readOnly || !grantable.has(key) || (action === "view" && Object.keys(area.actions).some((other) => other !== "view" && value.has(`${area.key}:${other}`)));
                return (
                  <td key={action}>
                    <Tip label={!readOnly && !grantable.has(key) ? `${meaning}. Not in your own role, so you cannot grant it.` : meaning}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        aria-label={`${area.label}: ${meaning}`}
                        className="matrix-cell"
                        data-readonly={readOnly || undefined}
                        disabled={locked}
                        onClick={() => toggle(key)}
                      >
                        <Check size={12} strokeWidth={3} aria-hidden />
                      </button>
                    </Tip>
                  </td>
                );
              })}
              {readOnly ? null : (
                <td>
                  <button type="button" className="matrix-row-toggle" onClick={() => toggleRow(area)} aria-label={`Toggle all ${area.label} permissions`}>
                    All
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TeamModule() {
  const can = useCan();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = React.useState<"people" | "roles" | "invites">("people");
  const enabled = can("team:view");
  const catalog = useQuery({ queryKey: ["admin", "team", "catalog"], queryFn: () => api<Catalog>("/admin/team/catalog"), enabled, staleTime: 300_000 });
  const roles = useQuery({ queryKey: ["admin", "team", "roles"], queryFn: () => api<{ items: Role[] }>("/admin/team/roles"), enabled });
  const members = useQuery({ queryKey: ["admin", "team", "members"], queryFn: () => api<{ items: Member[] }>("/admin/team/members"), enabled });
  const invitations = useQuery({ queryKey: ["admin", "team", "invitations"], queryFn: () => api<{ items: Invitation[] }>("/admin/team/invitations"), enabled });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin", "team"] });

  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [link, setLink] = React.useState<InviteResult | null>(null);
  const [roleEditor, setRoleEditor] = React.useState<Role | "new" | null>(null);
  const [changeRole, setChangeRole] = React.useState<Member | null>(null);
  const [activity, setActivity] = React.useState<Member | null>(null);
  const [confirm, setConfirm] = React.useState<{ title: string; description: string; label: string; destructive?: boolean; run: () => Promise<unknown> } | null>(null);

  const grantable = React.useMemo(() => new Set(catalog.data?.grantable ?? []), [catalog.data]);
  // A role can be assigned only if the operator holds everything in it.
  const assignable = (roles.data?.items ?? []).filter((role) => role.permissions.every((key) => grantable.has(key)) && (!role.isOwnerRole || grantable.size === (catalog.data?.areas ?? []).reduce((sum, area) => sum + Object.keys(area.actions).length, 0)));
  const pending = (invitations.data?.items ?? []).filter((invite) => invite.status === "PENDING");

  const memberColumns: Column<Member>[] = [
    {
      key: "name",
      head: "Person",
      cell: (member) => (
        <span className="acell">
          <span className="acell-avatar" aria-hidden>
            {initials(member.displayName)}
          </span>
          <span>
            <b className="font-semibold">{member.displayName}</b>
            {member.isSelf ? <span className="acell-sub"> · you</span> : null}
          </span>
        </span>
      ),
    },
    { key: "email", head: "Email", wide: true, cell: (member) => <span className="amuted">{member.email}</span> },
    {
      key: "role",
      head: "Role",
      cell: (member) => (
        <span className="acell">
          {member.isOwner ? (
            <Tip label="Platform owner. This access cannot be changed or removed.">
              <Crown size={13} aria-label="Platform owner" style={{ color: "var(--medal-gold)" }} tabIndex={0} />
            </Tip>
          ) : null}
          <span>{member.roles.map((role) => role.name).join(", ")}</span>
        </span>
      ),
    },
    { key: "status", head: "Status", cell: (member) => <StatusBadge status={member.status} /> },
    { key: "active", head: "Last active", align: "right", wide: true, cell: (member) => <span className="amuted">{member.lastActiveAt ? relativeTime(member.lastActiveAt) : "Never"}</span> },
  ];

  const memberActions = (member: Member): MenuAction[] => {
    const actions: MenuAction[] = [{ label: "View activity", icon: <History size={14} />, onSelect: () => setActivity(member) }];
    if (member.isOwner || member.isSelf) return actions;
    if (can("team:edit")) {
      actions.push({ label: "Change role", icon: <UserCog size={14} />, onSelect: () => setChangeRole(member) });
      actions.push(
        member.status === "ACTIVE"
          ? {
              label: "Suspend",
              icon: <Ban size={14} />,
              destructive: true,
              onSelect: () => setConfirm({ title: "Suspend this person?", description: `${member.displayName} is signed out everywhere and cannot sign in until restored.`, label: "Suspend", destructive: true, run: () => send(`/admin/team/members/${member.id}/suspend`, "POST") }),
            }
          : { label: "Restore", icon: <RotateCcw size={14} />, onSelect: () => setConfirm({ title: "Restore access?", description: member.displayName, label: "Restore", run: () => send(`/admin/team/members/${member.id}/restore`, "POST") }) },
      );
    }
    if (can("team:delete")) {
      actions.push({
        label: "Remove from team",
        icon: <Trash2 size={14} />,
        destructive: true,
        onSelect: () => setConfirm({ title: "Remove from the team?", description: `${member.displayName} loses all console access. Their history stays in the audit log.`, label: "Remove", destructive: true, run: () => send(`/admin/team/members/${member.id}`, "DELETE") }),
      });
    }
    return actions;
  };

  const inviteColumns: Column<Invitation>[] = [
    { key: "email", head: "Email", cell: (invite) => <span className="font-semibold">{invite.email}</span> },
    { key: "role", head: "Role", cell: (invite) => invite.role.name },
    { key: "status", head: "Status", cell: (invite) => <StatusBadge status={invite.status === "EXPIRED" ? "CLOSED" : invite.status === "REVOKED" ? "CANCELLED" : "PENDING"} /> },
    { key: "expires", head: "Expires", align: "right", wide: true, cell: (invite) => <span className="amuted">{invite.status === "PENDING" ? formatDate(invite.expiresAt) : "—"}</span> },
  ];
  const inviteActions = (invite: Invitation): MenuAction[] | null =>
    invite.status === "REVOKED" || !can("team:create")
      ? null
      : [
          {
            label: "New link",
            icon: <Send size={14} />,
            onSelect: () =>
              void send(`/admin/team/invitations/${invite.id}/resend`, "POST")
                .then((result) => {
                  setLink(result as InviteResult);
                  void refresh();
                })
                .catch((cause: unknown) => toast({ title: "Could not create a new link", description: cause instanceof ApiError ? cause.message : "Try again.", tone: "error" })),
          },
          {
            label: "Revoke",
            icon: <Ban size={14} />,
            destructive: true,
            onSelect: () => setConfirm({ title: "Revoke this invitation?", description: `The link sent to ${invite.email} stops working immediately.`, label: "Revoke", destructive: true, run: () => send(`/admin/team/invitations/${invite.id}/revoke`, "POST") }),
          },
        ];

  return (
    <AdminPage
      title="Team"
      tip="Invite people by email and decide exactly what each role can see and do."
      permission="team:view"
      actions={
        can("team:create") ? (
          <Button variant="primary" size="sm" onClick={() => setInviteOpen(true)}>
            <UserPlus aria-hidden /> Invite
          </Button>
        ) : undefined
      }
    >
      <div className="atool">
        <Segmented
          label="Team view"
          value={tab}
          onChange={setTab}
          options={[
            { value: "people", label: "People", count: members.data?.items.length ?? 0 },
            { value: "roles", label: "Roles", count: roles.data?.items.length ?? 0 },
            { value: "invites", label: "Invitations", ...(pending.length ? { count: pending.length } : {}) },
          ]}
        />
      </div>

      {tab === "people" ? (
        <DataTable label="Team members" rows={members.data?.items ?? []} columns={memberColumns} loading={members.isLoading} error={members.isError} onRetry={() => void members.refetch()} empty="No one on the team yet" actions={memberActions} />
      ) : null}

      {tab === "roles" ? (
        <div className="roles">
          {(roles.data?.items ?? []).map((role) => {
            const areas = catalog.data?.areas ?? [];
            return (
              <button key={role.id} type="button" className="role-card" onClick={() => setRoleEditor(role)}>
                <span className="role-card-name">
                  {role.name}
                  <span className="chip2">{role.isSystem ? "Built-in" : "Custom"}</span>
                </span>
                <span className="role-card-desc">{role.description || "Custom role"}</span>
                <span className="role-card-meter" role="img" aria-label={`Access to ${areas.filter((area) => role.permissions.some((key) => key.startsWith(`${area.key}:`))).length} of ${areas.length} areas`}>
                  {areas.map((area) => (
                    <i key={area.key} data-on={role.permissions.some((key) => key.startsWith(`${area.key}:`)) || undefined} title={area.label} />
                  ))}
                </span>
                <span className="amuted text-xs">
                  {role.memberCount} {role.memberCount === 1 ? "person" : "people"}
                </span>
              </button>
            );
          })}
          {can("team:manage") ? (
            <button type="button" className="role-card role-card-new" onClick={() => setRoleEditor("new")}>
              <Plus size={16} aria-hidden />
              New role
            </button>
          ) : null}
        </div>
      ) : null}

      {tab === "invites" ? (
        <DataTable label="Invitations" rows={invitations.data?.items ?? []} columns={inviteColumns} loading={invitations.isLoading} error={invitations.isError} empty="No invitations sent" actions={inviteActions} />
      ) : null}

      <InviteDialog
        open={inviteOpen}
        roles={assignable}
        onClose={() => setInviteOpen(false)}
        onInvited={(result) => {
          setInviteOpen(false);
          setLink(result);
          setTab("invites");
          void refresh();
        }}
      />
      <LinkDialog link={link} onClose={() => setLink(null)} />

      {catalog.data ? (
        <RoleEditor
          key={roleEditor === "new" ? "new" : (roleEditor?.id ?? "none")}
          target={roleEditor}
          catalog={catalog.data}
          canManage={can("team:manage")}
          onClose={() => setRoleEditor(null)}
          onSaved={() => {
            setRoleEditor(null);
            void refresh();
          }}
        />
      ) : null}

      <Dialog open={changeRole !== null} onOpenChange={(next) => (!next ? setChangeRole(null) : undefined)}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Change role</DialogTitle>
          <DialogDescription>{changeRole?.displayName} is signed out and picks up the new role on their next sign-in.</DialogDescription>
          {changeRole ? (
            <ChangeRole
              member={changeRole}
              roles={assignable}
              onDone={() => {
                setChangeRole(null);
                void refresh();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ActivityDrawer member={activity} onClose={() => setActivity(null)} />

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        confirmLabel={confirm?.label ?? "Confirm"}
        destructive={confirm?.destructive ?? false}
        onConfirm={async () => {
          await confirm?.run();
          await refresh();
        }}
      />
    </AdminPage>
  );
}

function InviteDialog({ open, roles, onClose, onInvited }: { open: boolean; roles: Role[]; onClose: () => void; onInvited: (result: InviteResult) => void }) {
  const [email, setEmail] = React.useState("");
  const [roleId, setRoleId] = React.useState<string>("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) {
      setEmail("");
      setRoleId("");
      setError(null);
    }
  }, [open]);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && roleId !== "";
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      onInvited((await send("/admin/team/invitations", "POST", { email: email.trim(), roleId })) as InviteResult);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The invitation was not created. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => (!next && !busy ? onClose() : undefined)}>
      <DialogContent className="max-w-sm">
        <DialogTitle>Invite to the team</DialogTitle>
        <DialogDescription>They get a private link that works once and expires in 7 days.</DialogDescription>
        <form className="mt-4 grid gap-3" onSubmit={(event) => void submit(event)}>
          <div>
            <Label htmlFor="invite-email">Work email</Label>
            <Input id="invite-email" type="email" autoComplete="off" autoFocus placeholder="name@company.com" value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <div>
            <Label id="invite-role-label">Role</Label>
            <Listbox aria-labelledby="invite-role-label" placeholder="Choose a role" value={roleId || undefined} onValueChange={setRoleId} options={roles.map((role) => ({ value: role.id, label: role.name, hint: role.description || `${role.permissions.length} permissions` }))} />
            {roles.length === 0 ? <FieldError message="Your role cannot assign any existing role." /> : null}
          </div>
          {error ? (
            <p role="alert" className="wiz-error">
              {error}
            </p>
          ) : null}
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={busy || !valid}>
              {busy ? <Loader2 aria-hidden className="animate-spin" /> : null}
              Create invitation
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The link is shown once. Email delivery is not connected in this build, so the inviter sends it. */
function LinkDialog({ link, onClose }: { link: InviteResult | null; onClose: () => void }) {
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => setCopied(false), [link]);
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.inviteUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Dialog open={link !== null} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent className="max-w-md">
        <DialogTitle>Invitation ready</DialogTitle>
        <DialogDescription>
          Send this link to <b className="text-ink">{link?.email}</b>. It works once, expires in {link?.expiresInDays} days, and is not shown again.
        </DialogDescription>
        <div className="invite-link mt-4">
          <code>{link?.inviteUrl}</code>
          <Button type="button" size="xs" variant={copied ? "light" : "primary"} onClick={() => void copy()}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <p className="wiz-help">Email delivery is not connected yet, so Zesk does not send this for you.</p>
        <div className="mt-4 flex justify-end">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ChangeRole({ member, roles, onDone }: { member: Member; roles: Role[]; onDone: () => void }) {
  const [roleId, setRoleId] = React.useState(member.roles[0]?.id ?? "");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <div className="mt-4 grid gap-3">
      <Listbox aria-label="Role" value={roleId || undefined} onValueChange={setRoleId} options={roles.map((role) => ({ value: role.id, label: role.name, hint: role.description }))} />
      {error ? (
        <p role="alert" className="wiz-error">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button
          variant="primary"
          size="sm"
          disabled={busy || !roleId || roleId === member.roles[0]?.id}
          onClick={() => {
            setBusy(true);
            setError(null);
            void send(`/admin/team/members/${member.id}`, "PATCH", { roleId })
              .then(onDone)
              .catch((cause: unknown) => setError(cause instanceof ApiError ? cause.message : "The role was not changed."))
              .finally(() => setBusy(false));
          }}
        >
          Change role
        </Button>
      </div>
    </div>
  );
}

function RoleEditor({ target, catalog, canManage, onClose, onSaved }: { target: Role | "new" | null; catalog: Catalog; canManage: boolean; onClose: () => void; onSaved: () => void }) {
  const role = target === "new" || target === null ? null : target;
  const editable = canManage && (target === "new" || (role !== null && !role.isSystem));
  const [name, setName] = React.useState(role?.name ?? "");
  const [description, setDescription] = React.useState(role?.description ?? "");
  const [permissions, setPermissions] = React.useState<Set<string>>(new Set(role?.permissions ?? []));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await send(role ? `/admin/team/roles/${role.id}` : "/admin/team/roles", role ? "PATCH" : "POST", { name: name.trim(), description: description.trim() || undefined, permissions: [...permissions] });
      onSaved();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The role was not saved. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Drawer
        open={target !== null}
        onClose={onClose}
        title={target === "new" ? "New role" : (role?.name ?? "")}
        subtitle={
          role ? (
            <>
              <span className="chip2">{role.isSystem ? "Built-in" : "Custom"}</span>
              <span>
                {role.memberCount} {role.memberCount === 1 ? "person" : "people"}
              </span>
            </>
          ) : (
            <span>Tick what this role may do. Everything else stays off.</span>
          )
        }
        footer={
          editable ? (
            <>
              {role && role.memberCount === 0 ? (
                <Button variant="ghost" size="sm" className="mr-auto text-danger" disabled={busy} onClick={() => setDeleting(true)}>
                  <Trash2 aria-hidden /> Delete
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" disabled={busy || name.trim().length < 2 || permissions.size === 0} onClick={() => void save()}>
                {busy ? <Loader2 aria-hidden className="animate-spin" /> : null}
                {role ? "Save role" : "Create role"}
              </Button>
            </>
          ) : undefined
        }
      >
        {editable ? (
          <div className="grid gap-3">
            <div>
              <Label htmlFor="role-name">Name</Label>
              <Input id="role-name" value={name} maxLength={40} placeholder="Regional reviewer" onChange={(event) => setName(event.target.value)} />
            </div>
            <div>
              <Label htmlFor="role-desc">Description</Label>
              <Input id="role-desc" value={description} maxLength={140} placeholder="Optional" onChange={(event) => setDescription(event.target.value)} />
            </div>
          </div>
        ) : role ? (
          <p className="text-[0.8125rem] text-muted">
            {role.description} {role.isSystem ? "Built-in roles cannot be edited. Create a custom role to change the mix." : ""}
          </p>
        ) : null}
        <div>
          <p className="adrawer-label">Permissions</p>
          <PermissionMatrix catalog={catalog} value={permissions} {...(editable ? { onChange: setPermissions } : {})} readOnly={!editable} />
        </div>
        {error ? (
          <p role="alert" className="wiz-error">
            {error}
          </p>
        ) : null}
      </Drawer>
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Delete this role?"
        description={role?.name}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          await send(`/admin/team/roles/${role!.id}`, "DELETE");
          onSaved();
        }}
      />
    </>
  );
}

function ActivityDrawer({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const query = useQuery({
    queryKey: ["admin", "team", "activity", member?.id],
    queryFn: () => api<{ items: Array<{ id: string; action: string; targetType: string; targetId: string; createdAt: string }> }>(`/admin/team/members/${member!.id}/activity`),
    enabled: member !== null,
  });
  return (
    <Drawer open={member !== null} onClose={onClose} title={member?.displayName ?? ""} subtitle={<span>{member?.email}</span>}>
      <div>
        <p className="adrawer-label">Recent activity</p>
        {query.isLoading ? (
          <div className="skeleton h-24 rounded-xl" />
        ) : (query.data?.items.length ?? 0) === 0 ? (
          <p className="panel-empty">No recorded actions yet.</p>
        ) : (
          <ul className="alist" style={{ marginInline: "-1rem" }}>
            {query.data!.items.map((item) => (
              <li key={item.id}>
                <span className="alist-main">
                  <b>{actionLabel(item.action)}</b>
                  <small>{item.targetType.toLowerCase().replaceAll("_", " ")}</small>
                </span>
                <time dateTime={item.createdAt}>{relativeTime(item.createdAt)}</time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Drawer>
  );
}
