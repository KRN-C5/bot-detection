import "dotenv/config";
import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getEnv } from "../../packages/config/src/env.js";
import { prisma } from "../../packages/database/src/index.js";
import { createApp } from "../../apps/api/src/app.js";

const app = createApp(getEnv());

afterAll(async () => {
  await prisma.$disconnect();
});

describe("authentication", () => {
  it("rejects a wrong password with a generic message", async () => {
    const response = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "creator1@clipx.test", password: "not-the-password" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(response.body.error.message).not.toContain("not found");
  });

  it("signs in, returns the session user and CSRF token, and serves /me", async () => {
    const agent = request.agent(app);
    const login = await agent
      .post("/api/v1/auth/login")
      .send({ email: "creator1@clipx.test", password: "Demo#12345" });

    expect(login.status).toBe(200);
    expect(login.body.data.user.email).toBe("creator1@clipx.test");
    expect(login.body.data.user.roles).toContain("CREATOR");
    expect(typeof login.body.data.csrfToken).toBe("string");
    expect(login.headers["set-cookie"]?.join(";")).toContain("clipx_at=");
    expect(login.headers["set-cookie"]?.join(";")).toContain("HttpOnly");

    const me = await agent.get("/api/v1/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data.user.id).toBe(login.body.data.user.id);
  });

  it("rejects a state-changing request without the CSRF header", async () => {
    const agent = request.agent(app);
    await agent
      .post("/api/v1/auth/login")
      .send({ email: "creator1@clipx.test", password: "Demo#12345" });

    const response = await agent
      .post("/api/v1/campaigns/cmp_5am_0001/join")
      .send({ acceptedRuleVersionId: "crv_5am_0001" });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CSRF_INVALID");
  });

  it("blocks a creator from the admin console", async () => {
    const agent = request.agent(app);
    await agent
      .post("/api/v1/auth/login")
      .send({ email: "creator1@clipx.test", password: "Demo#12345" });

    const response = await agent.get("/api/v1/admin/dashboard");
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("PERMISSION_DENIED");
  });

  it("requires authentication for the wallet", async () => {
    const response = await request(app).get("/api/v1/wallet");
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTH_REQUIRED");
  });

  it("rotates the refresh token and revokes the session on logout", async () => {
    const agent = request.agent(app);
    const login = await agent
      .post("/api/v1/auth/login")
      .send({ email: "creator1@clipx.test", password: "Demo#12345" });
    const csrf = login.body.data.csrfToken as string;

    const refreshed = await agent.post("/api/v1/auth/refresh").set("x-csrf-token", csrf).send({});
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.csrfToken).not.toBe(csrf);

    const logout = await agent
      .post("/api/v1/auth/logout")
      .set("x-csrf-token", refreshed.body.data.csrfToken)
      .send({});
    expect(logout.status).toBe(200);
    expect(logout.body.data.signedOut).toBe(true);

    const me = await agent.get("/api/v1/auth/me");
    expect(me.status).toBe(401);
  });
});
