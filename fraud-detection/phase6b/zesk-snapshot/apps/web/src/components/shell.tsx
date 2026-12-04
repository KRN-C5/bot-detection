"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  BookOpen,
  Building2,
  ChartLine,
  CircleUserRound,
  History,
  Settings2,
  Users,
  Compass,
  FileCheck2,
  LayoutDashboard,
  ListChecks,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  Send,
  ShieldCheck,
  UserPlus,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import type { SessionUser } from "@clipx/contracts";
import { useAuth } from "./providers";
import { usePreferences } from "./preferences";
import { ThemeSwitch } from "./theme-switch";
import { Logo } from "./logo";
import { initials } from "@/lib/utils";
import { Tip } from "./os/tooltip";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const DISCOVER: NavItem = { href: "/discover", label: "Discover", icon: Compass };
const PROFILE: NavItem = { href: "/app/profile", label: "Profile", icon: CircleUserRound };

interface AdminModule extends NavItem {
  group: "Manage" | "Money" | "Platform";
  permission: string | null;
}

export const ADMIN_MODULES: AdminModule[] = [
  { href: "/admin/campaigns", label: "Campaigns", icon: Megaphone, group: "Manage", permission: "campaigns:view" },
  { href: "/admin/submissions", label: "Submissions", icon: ListChecks, group: "Manage", permission: "submissions:view" },
  { href: "/admin/users", label: "Creators", icon: Users, group: "Manage", permission: "users:view" },
  { href: "/admin/brands", label: "Brands", icon: Building2, group: "Manage", permission: "brands:view" },
  { href: "/admin/payouts", label: "Payouts", icon: Wallet, group: "Money", permission: "payouts:view" },
  { href: "/admin/ledger", label: "Ledger", icon: BookOpen, group: "Money", permission: "finance:view" },
  { href: "/admin/reports", label: "Reports", icon: ChartLine, group: "Platform", permission: "analytics:view" },
  { href: "/admin/team", label: "Team", icon: ShieldCheck, group: "Platform", permission: "team:view" },
  { href: "/admin/settings", label: "Settings", icon: Settings2, group: "Platform", permission: "settings:view" },
  { href: "/admin/audit", label: "Audit log", icon: History, group: "Platform", permission: "audit:view" },
];

/** Navigation follows the signed-in role, not the page, so it never changes under the visitor. */
function navigation(user: SessionUser | null): NavGroup[] {
  if (!user) {
    return [
      { title: "Marketplace", items: [DISCOVER] },
      {
        title: "Account",
        items: [
          { href: "/login", label: "Sign in", icon: LogIn },
          { href: "/register", label: "Create account", icon: UserPlus },
        ],
      },
    ];
  }
  if (user.isAdmin) {
    // Deny by default: a module appears only when the role carries its view permission.
    const allowed = (permission: string | null) =>
      permission === null || user.permissions.includes("*") || user.permissions.includes(permission);
    const manage = ADMIN_MODULES.filter((module) => module.group === "Manage" && allowed(module.permission));
    const money = ADMIN_MODULES.filter((module) => module.group === "Money" && allowed(module.permission));
    const platform = ADMIN_MODULES.filter((module) => module.group === "Platform" && allowed(module.permission));
    return [
      { title: "Console", items: [{ href: "/admin", label: "Overview", icon: LayoutDashboard }, DISCOVER] },
      ...(manage.length ? [{ title: "Manage", items: manage }] : []),
      ...(money.length ? [{ title: "Money", items: money }] : []),
      ...(platform.length ? [{ title: "Platform", items: platform }] : []),
      { title: "Account", items: [PROFILE] },
    ];
  }
  if (user.activeWorkspace?.type === "BRAND") {
    return [
      { title: "Marketplace", items: [DISCOVER] },
      {
        title: "Campaigns",
        items: [
          { href: "/brand", label: "Overview", icon: LayoutDashboard },
          { href: "/brand/new", label: "New campaign", icon: PlusCircle },
          { href: "/brand/review", label: "Reviews", icon: ListChecks },
          { href: "/brand/payouts", label: "Payouts", icon: Wallet },
        ],
      },
      { title: "Account", items: [PROFILE] },
    ];
  }
  return [
    { title: "Marketplace", items: [DISCOVER] },
    {
      title: "Your work",
      items: [
        { href: "/app", label: "Overview", icon: LayoutDashboard },
        { href: "/app/campaigns", label: "My campaigns", icon: Megaphone },
        { href: "/app/drafts", label: "Drafts", icon: FileCheck2 },
        { href: "/app/submissions", label: "Submissions", icon: Send },
        { href: "/app/analytics", label: "Analytics", icon: ChartLine },
        { href: "/app/wallet", label: "Wallet", icon: Wallet },
      ],
    },
    { title: "Account", items: [PROFILE] },
  ];
}

/** The longest matching href wins, so /app/wallet lights Wallet and not Overview. */
function activeHref(pathname: string, groups: NavGroup[]): string | null {
  if (pathname.startsWith("/campaigns")) return "/discover";
  let best: string | null = null;
  for (const group of groups) {
    for (const item of group.items) {
      const match = pathname === item.href || pathname.startsWith(`${item.href}/`);
      if (match && (!best || item.href.length > best.length)) best = item.href;
    }
  }
  return best;
}

function roleLabel(user: SessionUser): string {
  if (user.isAdmin) return "Platform admin";
  return user.activeWorkspace?.type === "BRAND" ? "Brand workspace" : "Creator";
}

function NavList({
  groups,
  current,
  onNavigate,
}: {
  groups: NavGroup[];
  current: string | null;
  onNavigate?: () => void;
}) {
  return (
    <>
      {groups.map((group) => (
        <div className="rail-group" key={group.title}>
          <p className="rail-group-title">{group.title}</p>
          <ul>
            {group.items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="rail-link"
                  aria-current={current === item.href ? "page" : undefined}
                  {...(onNavigate ? { onClick: onNavigate } : {})}
                >
                  <item.icon aria-hidden size={17} strokeWidth={1.75} />
                  <span className="rail-label">{item.label}</span>
                  <span className="rail-tip" aria-hidden>
                    {item.label}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

export function ProductShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { rail, setRail } = usePreferences();
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = React.useState(false);

  const groups = React.useMemo(() => navigation(loading ? null : user), [loading, user]);
  const current = activeHref(pathname, groups);
  const collapsed = rail === "collapsed";

  React.useEffect(() => {
    setDrawer(false);
  }, [pathname]);

  const signOut = React.useCallback(() => {
    void logout().then(() => router.push("/"));
  }, [logout, router]);

  const RailToggle = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <div className="shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>

      <aside className="rail" aria-label="Sidebar">
        <div className="rail-head">
          <Logo className="rail-logo" href={user ? "/discover" : "/"} />
          <button
            type="button"
            className="icon-button rail-toggle"
            aria-expanded={!collapsed}
            aria-controls="rail-nav"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setRail(collapsed ? "expanded" : "collapsed")}
          >
            <RailToggle aria-hidden size={17} strokeWidth={1.75} />
          </button>
        </div>

        <nav id="rail-nav" className="rail-nav" aria-label="Main">
          <NavList groups={groups} current={current} />
        </nav>

        {user ? (
          <div className="rail-foot">
            <Link href="/app/profile" className="rail-user" aria-label={`Profile: ${user.displayName}`}>
              <span className="avatar" aria-hidden>
                {initials(user.displayName)}
              </span>
              <span className="rail-user-text">
                <span>{user.displayName}</span>
                <small>{user.activeWorkspace?.name ?? roleLabel(user)}</small>
              </span>
            </Link>
            <button type="button" className="rail-link rail-signout" onClick={signOut}>
              <LogOut aria-hidden size={17} strokeWidth={1.75} />
              <span className="rail-label">Sign out</span>
              <span className="rail-tip" aria-hidden>
                Sign out
              </span>
            </button>
          </div>
        ) : null}
      </aside>

      <div className="shell-body">
        <header className="topbar">
          <DialogPrimitive.Root open={drawer} onOpenChange={setDrawer}>
            <DialogPrimitive.Trigger asChild>
              <button type="button" className="icon-button topbar-menu" aria-label="Open navigation">
                <Menu aria-hidden size={17} />
              </button>
            </DialogPrimitive.Trigger>
            <DialogPrimitive.Portal>
              <DialogPrimitive.Overlay className="dialog-overlay fixed inset-0 z-50" />
              <DialogPrimitive.Content className="nav-drawer" aria-describedby={undefined}>
                <div className="rail-head">
                  <DialogPrimitive.Title asChild>
                    <span className="zesk-wordmark" data-tone="brand">
                      Zesk
                    </span>
                  </DialogPrimitive.Title>
                  <DialogPrimitive.Close className="icon-button" aria-label="Close navigation">
                    <X aria-hidden size={17} />
                  </DialogPrimitive.Close>
                </div>
                <nav className="rail-nav" aria-label="Main">
                  <NavList groups={groups} current={current} onNavigate={() => setDrawer(false)} />
                </nav>
                {user ? (
                  <div className="rail-foot">
                    <button type="button" className="rail-link" onClick={signOut}>
                      <LogOut aria-hidden size={17} strokeWidth={1.75} />
                      <span className="rail-label">Sign out</span>
                    </button>
                  </div>
                ) : null}
              </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
          </DialogPrimitive.Root>

          <Logo className="topbar-logo" href={user ? "/discover" : "/"} />

          <Tip label="Sandbox pilot. No real money moves." side="bottom" align="start">
            <button type="button" className="topbar-note">
              <span className="pilot-dot" aria-hidden />
              Sandbox
            </button>
          </Tip>

          <div className="topbar-actions">
            <ThemeSwitch />
            {loading ? (
              <span className="skeleton h-8 w-8 rounded-full" aria-hidden />
            ) : user ? (
              <Link href="/app/profile" className="avatar avatar-link" aria-label={`Profile: ${user.displayName}`}>
                {initials(user.displayName)}
              </Link>
            ) : (
              <>
                <Link href="/login" className="topbar-signin">
                  Sign in
                </Link>
                <Link href="/register" className="topbar-cta">
                  Create account
                </Link>
              </>
            )}
          </div>
        </header>

        <main id="main" className="shell-main" key={pathname}>
          {children}
        </main>
      </div>
    </div>
  );
}
