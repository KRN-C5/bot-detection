import { describe, expect, it } from "vitest";
import { inferResourceKind, validateResourceUrl } from "../../apps/api/src/safe-url";
import { CONSOLE_AREAS, CONSOLE_PERMISSION_KEYS, expandConsolePermissions, permissionSetAllows, permissionsForRoles, ungrantablePermissions } from "../../packages/auth/src/permissions";
import { availableCampaignActions, nextCampaignStatus } from "../../packages/contracts/src/lifecycle";

describe("resource links", () => {
  it("accepts ordinary https links and infers their type", () => {
    const drive = validateResourceUrl(" https://drive.google.com/drive/folders/abc ");
    expect(drive).toMatchObject({ ok: true, host: "drive.google.com" });
    expect(inferResourceKind("drive.google.com")).toBe("DRIVE");
    expect(inferResourceKind("www.notion.so")).toBe("NOTION");
    expect(inferResourceKind("youtu.be")).toBe("VIDEO");
    expect(inferResourceKind("brand.example.com")).toBe("LINK");
    expect(inferResourceKind("notdropbox.com")).toBe("LINK");
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "http://drive.google.com/x",
    "https://user:pass@example.com/x",
    "https://localhost/x",
    "https://127.0.0.1/x",
    "https://10.0.0.8/x",
    "https://192.168.1.1/x",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]/x",
    "https://intranet/x",
    "https://files.internal/x",
    "https://example.com:8443/x",
    "ftp://example.com/x",
    "not a url",
    `https://example.com/${"a".repeat(700)}`,
  ])("refuses %s", (url) => {
    expect(validateResourceUrl(url).ok).toBe(false);
  });
});

describe("campaign lifecycle", () => {
  it("allows only listed transitions", () => {
    expect(nextCampaignStatus({ from: "ACTIVE", action: "pause", actor: "owner" })).toEqual({ ok: true, to: "PAUSED" });
    expect(nextCampaignStatus({ from: "PAUSED", action: "resume", actor: "admin" })).toEqual({ ok: true, to: "ACTIVE" });
    expect(nextCampaignStatus({ from: "DRAFT", action: "pause", actor: "owner" })).toEqual({ ok: false, reason: "INVALID_FROM_STATE" });
    expect(nextCampaignStatus({ from: "COMPLETED", action: "resume", actor: "admin" })).toEqual({ ok: false, reason: "INVALID_FROM_STATE" });
    expect(nextCampaignStatus({ from: "ACTIVE", action: "publish", actor: "admin" })).toEqual({ ok: false, reason: "UNKNOWN_ACTION" });
  });

  it("keeps suspension to admins and requires a reason", () => {
    expect(nextCampaignStatus({ from: "ACTIVE", action: "suspend", actor: "owner", reason: "x" })).toEqual({ ok: false, reason: "ACTOR_NOT_ALLOWED" });
    expect(nextCampaignStatus({ from: "ACTIVE", action: "suspend", actor: "admin" })).toEqual({ ok: false, reason: "REASON_REQUIRED" });
    expect(nextCampaignStatus({ from: "ACTIVE", action: "suspend", actor: "admin", reason: "View fraud under review" })).toEqual({ ok: true, to: "SUSPENDED" });
    expect(nextCampaignStatus({ from: "SUSPENDED", action: "reinstate", actor: "owner", reason: "x" }).ok).toBe(false);
  });

  it("will not put an ended campaign back on sale", () => {
    const ended = new Date("2026-01-01T00:00:00Z");
    expect(nextCampaignStatus({ from: "PAUSED", action: "resume", actor: "owner", endsAt: ended, now: new Date("2026-02-01T00:00:00Z") })).toEqual({ ok: false, reason: "ENDED" });
  });

  it("lists the actions a menu may offer", () => {
    expect(availableCampaignActions("ACTIVE", "owner")).toEqual(["pause", "close"]);
    expect(availableCampaignActions("ACTIVE", "admin")).toEqual(["pause", "close", "suspend"]);
    expect(availableCampaignActions("ARCHIVED", "admin")).toEqual([]);
  });
});

describe("console permissions", () => {
  it("defines a key for every cell of the matrix", () => {
    expect(CONSOLE_AREAS.map((area) => area.key)).toEqual(["users", "brands", "campaigns", "submissions", "verification", "reviews", "finance", "payouts", "reports", "analytics", "team", "settings", "audit"]);
    expect(CONSOLE_PERMISSION_KEYS.has("team:manage")).toBe(true);
    expect(CONSOLE_PERMISSION_KEYS.has("*")).toBe(false);
  });

  it("expands stored keys and drops anything unknown, including the wildcard", () => {
    const expanded = expandConsolePermissions(["payouts:approve", "*", "ledger:adjust", "audit:view"]);
    expect(expanded.has("payout:release")).toBe(true);
    expect(expanded.has("audit:read")).toBe(true);
    expect(expanded.has("*")).toBe(false);
    expect(expanded.has("ledger:adjust")).toBe(false);
  });

  it("denies by default", () => {
    expect(permissionSetAllows([], "users:view")).toBe(false);
    expect(permissionSetAllows(["users:view"], "users:manage")).toBe(false);
    expect(permissionSetAllows(["*"], "anything:at-all")).toBe(true);
  });

  it("reports the permissions an operator cannot hand out", () => {
    expect(ungrantablePermissions(["users:view", "team:create"], ["users:view", "finance:manage"])).toEqual(["finance:manage"]);
    expect(ungrantablePermissions(["*"], ["finance:manage", "team:manage"])).toEqual([]);
  });

  it("keeps creators and brands out of every console area", () => {
    for (const role of ["CREATOR", "BRAND_OWNER", "BRAND_ADMIN", "BRAND_MODERATOR"]) {
      const held = permissionsForRoles([role]);
      expect([...held].filter((key) => CONSOLE_PERMISSION_KEYS.has(key)), role).toEqual([]);
    }
  });

  it("only the Super Admin can manage roles out of the box", () => {
    expect(permissionsForRoles(["PLATFORM_ADMIN"]).has("team:manage")).toBe(false);
    expect(permissionsForRoles(["SUPER_ADMIN"]).has("*")).toBe(true);
  });
});
