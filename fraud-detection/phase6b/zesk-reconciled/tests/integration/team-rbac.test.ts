import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getEnv } from "../../packages/config/src/env.js";
import { prisma } from "../../packages/database/src/index.js";
import { createApp } from "../../apps/api/src/app.js";

const app = createApp(getEnv());
const stamp = Date.now().toString(36);
const inviteEmail = `rbac.${stamp}@clipx.test`;
const secondEmail = `rbac2.${stamp}@clipx.test`;
const roleName = `Regional reviewer ${stamp}`;
const PASSWORD = "Correct-Horse-9!";

interface Session {
  agent: ReturnType<typeof request.agent>;
  csrf: string;
  user: { id: string; isAdmin: boolean; permissions: string[] };
}
const sessions = new Map<string, Session>();

/** One login per account for the whole file: the login endpoint is rate limited, as it should be. */
async function signIn(email: string, password = "Demo#12345"): Promise<Session> {
  const cached = sessions.get(email);
  if (cached) return cached;
  const agent = request.agent(app);
  const login = await agent.post("/api/v1/auth/login").send({ email, password });
  expect(login.status, `login ${email}`).toBe(200);
  const session = { agent, csrf: login.body.data.csrfToken as string, user: login.body.data.user };
  sessions.set(email, session);
  return session;
}

const tokenOf = (inviteUrl: string) => inviteUrl.split("/invite/")[1]!;

let roleId = "";
let inviteToken = "";
let invitationId = "";
let employeeId = "";

afterAll(async () => {
  const users = await prisma.user.findMany({ where: { email: { in: [inviteEmail, secondEmail] } }, select: { id: true } });
  const ids = users.map((user) => user.id);
  await prisma.teamInvitation.deleteMany({ where: { email: { in: [inviteEmail, secondEmail] } } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetId: { in: [...ids, roleId] } }] } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.role.deleteMany({ where: { name: { startsWith: "Regional reviewer" }, isSystem: false } });
  await prisma.$disconnect();
});

beforeAll(async () => {
  await prisma.user.updateMany({ where: { email: "owner@clipx.test" }, data: { status: "ACTIVE" } });
});

describe("console access is deny by default", () => {
  it("rejects visitors and non-team accounts", async () => {
    expect((await request(app).get("/api/v1/admin/dashboard")).status).toBe(401);
    const creator = await signIn("creator1@clipx.test");
    expect((await creator.agent.get("/api/v1/admin/dashboard")).status).toBe(403);
    expect((await creator.agent.get("/api/v1/admin/team/members")).status).toBe(403);
    const brand = await signIn("brand@clipx.test");
    expect((await brand.agent.get("/api/v1/admin/users")).status).toBe(403);
  });

  it("limits a finance manager to the areas in their role", async () => {
    const finance = await signIn("finance@clipx.test");
    expect((await finance.agent.get("/api/v1/admin/ledger/transactions")).status).toBe(200);
    expect((await finance.agent.get("/api/v1/admin/users")).status).toBe(403);
    expect((await finance.agent.get("/api/v1/admin/team/members")).status).toBe(403);
    const invite = await finance.agent.post("/api/v1/admin/team/invitations").set("x-csrf-token", finance.csrf).send({ email: secondEmail, roleId: "rol_support_agent" });
    expect(invite.status).toBe(403);
  });
});

describe("custom roles", () => {
  it("lets the owner create a role from the permission matrix", async () => {
    const owner = await signIn("owner@clipx.test");
    const created = await owner.agent
      .post("/api/v1/admin/team/roles")
      .set("x-csrf-token", owner.csrf)
      .send({ name: roleName, description: "Verifies submissions only", permissions: ["submissions:view", "submissions:approve"] });
    expect(created.status).toBe(201);
    roleId = created.body.data.role.id;
    expect(created.body.data.role.isSystem).toBe(false);
    expect(created.body.data.role.permissions).toEqual(["submissions:approve", "submissions:view"]);
  });

  it("rejects unknown permission keys and wildcard grants", async () => {
    const owner = await signIn("owner@clipx.test");
    for (const permissions of [["*"], ["ledger:adjust"], ["submissions:view", "not:real"]]) {
      const response = await owner.agent.post("/api/v1/admin/team/roles").set("x-csrf-token", owner.csrf).send({ name: `Bad ${stamp}`, permissions });
      expect(response.status, JSON.stringify(permissions)).toBe(400);
    }
  });

  it("stops an operator granting permissions they do not hold", async () => {
    // The platform manager can invite and assign, but holds neither team:manage nor finance:manage.
    const admin = await signIn("admin@clipx.test");
    const create = await admin.agent.post("/api/v1/admin/team/roles").set("x-csrf-token", admin.csrf).send({ name: `Escalate ${stamp}`, permissions: ["finance:manage"] });
    expect(create.status).toBe(403);
    const superInvite = await admin.agent.post("/api/v1/admin/team/invitations").set("x-csrf-token", admin.csrf).send({ email: secondEmail, roleId: "rol_super_admin" });
    expect(superInvite.status).toBe(403);
    const financeInvite = await admin.agent.post("/api/v1/admin/team/invitations").set("x-csrf-token", admin.csrf).send({ email: secondEmail, roleId: "rol_finance_admin" });
    expect(financeInvite.status).toBe(403);
    expect(await prisma.teamInvitation.count({ where: { email: secondEmail } })).toBe(0);
  });

  it("refuses to edit or delete a built-in role", async () => {
    const owner = await signIn("owner@clipx.test");
    const edit = await owner.agent.patch("/api/v1/admin/team/roles/rol_support_agent").set("x-csrf-token", owner.csrf).send({ name: "Support plus", permissions: ["users:view", "finance:manage"] });
    expect(edit.status).toBe(403);
    expect((await owner.agent.delete("/api/v1/admin/team/roles/rol_support_agent").set("x-csrf-token", owner.csrf)).status).toBe(403);
  });
});

describe("invitations", () => {
  it("creates one pending invitation per email and stores only a hash of the token", async () => {
    const owner = await signIn("owner@clipx.test");
    const invite = await owner.agent.post("/api/v1/admin/team/invitations").set("x-csrf-token", owner.csrf).send({ email: inviteEmail.toUpperCase(), roleId });
    expect(invite.status).toBe(201);
    inviteToken = tokenOf(invite.body.data.inviteUrl);
    invitationId = invite.body.data.invitationId;
    expect(inviteToken.length).toBeGreaterThanOrEqual(40);

    const stored = await prisma.teamInvitation.findUniqueOrThrow({ where: { id: invitationId } });
    expect(stored.email).toBe(inviteEmail);
    expect(stored.tokenHash).not.toContain(inviteToken);
    expect(stored.tokenHash).toMatch(/^[a-f0-9]{64}$/);

    const again = await owner.agent.post("/api/v1/admin/team/invitations").set("x-csrf-token", owner.csrf).send({ email: inviteEmail, roleId });
    expect(again.status).toBe(400);
  });

  it("a resend replaces the link and the old one stops working", async () => {
    const owner = await signIn("owner@clipx.test");
    const resend = await owner.agent.post(`/api/v1/admin/team/invitations/${invitationId}/resend`).set("x-csrf-token", owner.csrf).send({});
    expect(resend.status).toBe(200);
    const fresh = tokenOf(resend.body.data.inviteUrl);
    expect(fresh).not.toBe(inviteToken);
    expect((await request(app).get(`/api/v1/team-invitations/${inviteToken}`)).status).toBe(400);
    inviteToken = fresh;
  });

  it("shows the invitee who invited them and as what, without leaking anything else", async () => {
    const preview = await request(app).get(`/api/v1/team-invitations/${inviteToken}`);
    expect(preview.status).toBe(200);
    expect(preview.body.data).toMatchObject({ email: inviteEmail, roleName, hasAccount: false });
    expect(Object.keys(preview.body.data).sort()).toEqual(["email", "expiresAt", "hasAccount", "invitedBy", "roleName"]);
    expect((await request(app).get("/api/v1/team-invitations/not-a-token")).status).toBe(400);
  });

  it("accepts once, even when two requests race", async () => {
    const attempt = () => request(app).post(`/api/v1/team-invitations/${inviteToken}/accept`).send({ displayName: "Riya Verifier", password: PASSWORD });
    const results = await Promise.all([attempt(), attempt(), attempt()]);
    const statuses = results.map((result) => result.status).sort();
    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(await prisma.user.count({ where: { email: inviteEmail } })).toBe(1);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: inviteEmail }, include: { userRoles: true } });
    employeeId = user.id;
    expect(user.userRoles).toHaveLength(1);
    expect(user.userRoles[0]!.roleId).toBe(roleId);

    expect((await attempt()).status).toBe(400);
  });

  it("rejects an expired invitation", async () => {
    const owner = await signIn("owner@clipx.test");
    const invite = await owner.agent.post("/api/v1/admin/team/invitations").set("x-csrf-token", owner.csrf).send({ email: secondEmail, roleId });
    expect(invite.status).toBe(201);
    await prisma.teamInvitation.update({ where: { id: invite.body.data.invitationId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const token = tokenOf(invite.body.data.inviteUrl);
    expect((await request(app).post(`/api/v1/team-invitations/${token}/accept`).send({ displayName: "Late Comer", password: PASSWORD })).status).toBe(400);
    expect(await prisma.user.count({ where: { email: secondEmail } })).toBe(0);
  });
});

describe("the invited employee", () => {
  it("sees and does only what the custom role allows", async () => {
    const employee = await signIn(inviteEmail, PASSWORD);
    expect(employee.user.isAdmin).toBe(true);
    expect(employee.user.permissions).toEqual(expect.arrayContaining(["submissions:view", "submissions:approve", "submission:override"]));
    expect(employee.user.permissions).not.toContain("*");

    expect((await employee.agent.get("/api/v1/admin/dashboard")).status).toBe(200);
    expect((await employee.agent.get("/api/v1/admin/submissions")).status).toBe(200);
    for (const path of ["/campaigns", "/users", "/brands", "/payouts", "/ledger/transactions", "/audit-logs", "/analytics", "/settings", "/team/members", "/team/roles"]) {
      expect((await employee.agent.get(`/api/v1/admin${path}`)).status, path).toBe(403);
    }
    // The overview does not leak revenue to a role without finance access.
    expect((await employee.agent.get("/api/v1/admin/dashboard")).body.data.overview.revenueMinor).toBeNull();
  });

  it("cannot escalate through the team API", async () => {
    const employee = await signIn(inviteEmail, PASSWORD);
    const calls = [
      employee.agent.post("/api/v1/admin/team/roles").set("x-csrf-token", employee.csrf).send({ name: "Mine", permissions: ["submissions:view"] }),
      employee.agent.patch(`/api/v1/admin/team/roles/${roleId}`).set("x-csrf-token", employee.csrf).send({ name: roleName, permissions: ["submissions:view", "finance:manage"] }),
      employee.agent.patch(`/api/v1/admin/team/members/${employeeId}`).set("x-csrf-token", employee.csrf).send({ roleId: "rol_super_admin" }),
      employee.agent.post("/api/v1/admin/team/invitations").set("x-csrf-token", employee.csrf).send({ email: secondEmail, roleId: "rol_super_admin" }),
      employee.agent.post("/api/v1/admin/campaigns/cmp_indie_0001/settle").set("x-csrf-token", employee.csrf).send({}),
    ];
    for (const response of await Promise.all(calls)) expect(response.status).toBe(403);
  });

  it("requires the CSRF token on state-changing requests", async () => {
    const owner = await signIn("owner@clipx.test");
    const response = await owner.agent.post("/api/v1/admin/team/roles").send({ name: `No csrf ${stamp}`, permissions: ["users:view"] });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CSRF_INVALID");
  });

  it("gains a permission the moment the role is edited, and loses access the moment they are suspended", async () => {
    const owner = await signIn("owner@clipx.test");
    const employee = await signIn(inviteEmail, PASSWORD);
    sessions.delete(inviteEmail);
    expect((await employee.agent.get("/api/v1/admin/campaigns")).status).toBe(403);

    const edit = await owner.agent
      .patch(`/api/v1/admin/team/roles/${roleId}`)
      .set("x-csrf-token", owner.csrf)
      .send({ name: roleName, permissions: ["submissions:view", "submissions:approve", "campaigns:view"] });
    expect(edit.status).toBe(200);
    expect((await employee.agent.get("/api/v1/admin/campaigns")).status).toBe(200);

    const suspend = await owner.agent.post(`/api/v1/admin/team/members/${employeeId}/suspend`).set("x-csrf-token", owner.csrf).send({});
    expect(suspend.status).toBe(200);
    // Same cookies, same still-unexpired access token: refused on the very next request.
    expect((await employee.agent.get("/api/v1/admin/dashboard")).status).toBe(401);
    const login = await request(app).post("/api/v1/auth/login").send({ email: inviteEmail, password: PASSWORD });
    expect(login.status).toBe(403);
  });
});

describe("owner protection", () => {
  it("nobody can suspend, demote or remove the platform owner, or change their own access", async () => {
    const admin = await signIn("admin@clipx.test");
    const owner = await signIn("owner@clipx.test");
    const ownerId = owner.user.id as string;

    expect((await admin.agent.post(`/api/v1/admin/team/members/${ownerId}/suspend`).set("x-csrf-token", admin.csrf).send({})).status).toBe(403);
    expect((await admin.agent.patch(`/api/v1/admin/team/members/${ownerId}`).set("x-csrf-token", admin.csrf).send({ roleId: "rol_support_agent" })).status).toBe(403);
    expect((await owner.agent.delete(`/api/v1/admin/team/members/${ownerId}`).set("x-csrf-token", owner.csrf)).status).toBe(403);
    expect((await owner.agent.post(`/api/v1/admin/team/members/${ownerId}/suspend`).set("x-csrf-token", owner.csrf).send({})).status).toBe(403);
    expect((await admin.agent.post(`/api/v1/admin/users/${ownerId}/status`).set("x-csrf-token", admin.csrf).send({ status: "SUSPENDED", reason: "test" })).status).toBe(403);

    const stillOwner = await prisma.user.findUniqueOrThrow({ where: { id: ownerId }, include: { userRoles: { include: { role: true } } } });
    expect(stillOwner.status).toBe("ACTIVE");
    expect(stillOwner.userRoles.map((entry) => entry.role.key)).toContain("SUPER_ADMIN");
  });

  it("records team changes in the audit log", async () => {
    const actions = await prisma.auditLog.findMany({ where: { OR: [{ targetId: roleId }, { targetId: employeeId }, { targetId: invitationId }] }, select: { action: true } });
    const seen = new Set(actions.map((entry) => entry.action));
    for (const action of ["TEAM_ROLE_CREATED", "TEAM_ROLE_UPDATED", "TEAM_INVITATION_SENT", "TEAM_INVITATION_RESENT", "TEAM_INVITATION_ACCEPTED", "TEAM_MEMBER_SUSPENDED"]) {
      expect(seen, action).toContain(action);
    }
  });
});
