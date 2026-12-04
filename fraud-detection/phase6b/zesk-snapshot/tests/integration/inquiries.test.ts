import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getEnv } from "../../packages/config/src/env.js";
import { prisma } from "../../packages/database/src/index.js";
import { createApp } from "../../apps/api/src/app.js";

const app = createApp(getEnv());
const created: string[] = [];

afterAll(async () => {
  await prisma.inquiry.deleteMany({ where: { submissionKey: { in: created } } });
  await prisma.$disconnect();
});

function validInquiry(overrides: Record<string, unknown> = {}) {
  const submissionKey = randomUUID();
  created.push(submissionKey);
  return {
    audience: "AGENCY",
    submissionKey,
    name: "Ananya Rao",
    email: "Ananya@Example.com",
    companyName: "Northlight Media",
    campaignInterest: "BOTH",
    monthlyBudgetRange: "Prefer not to say",
    ...overrides,
  };
}

describe("public inquiries", () => {
  it("saves a valid request without a session and normalises the email", async () => {
    const body = validInquiry();
    const response = await request(app).post("/api/v1/inquiries").send(body);

    expect(response.status).toBe(201);
    expect(response.body.data.inquiry.status).toBe("NEW");
    expect(response.body.data.inquiry.duplicate).toBe(false);

    const row = await prisma.inquiry.findUniqueOrThrow({ where: { submissionKey: body.submissionKey } });
    expect(row.email).toBe("ananya@example.com");
    expect(row.monthlyBudgetRange).toBe("Prefer not to say");
    expect(row.phone).toBeNull();
  });

  it("returns the stored request when the same form is submitted again", async () => {
    const body = validInquiry();
    const first = await request(app).post("/api/v1/inquiries").send(body);
    const second = await request(app).post("/api/v1/inquiries").send(body);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.data.inquiry.id).toBe(first.body.data.inquiry.id);
    expect(second.body.data.inquiry.duplicate).toBe(true);
    expect(await prisma.inquiry.count({ where: { submissionKey: body.submissionKey } })).toBe(1);
  });

  it("creates one row when two identical requests arrive together", async () => {
    const body = validInquiry();
    const [a, b] = await Promise.all([
      request(app).post("/api/v1/inquiries").send(body),
      request(app).post("/api/v1/inquiries").send(body),
    ]);

    expect([a.status, b.status].every((status) => status === 200 || status === 201)).toBe(true);
    expect(a.body.data.inquiry.id).toBe(b.body.data.inquiry.id);
    expect(await prisma.inquiry.count({ where: { submissionKey: body.submissionKey } })).toBe(1);
  });

  it("rejects invalid input with field-level messages and stores nothing", async () => {
    const body = validInquiry({ email: "not-an-email", name: "A", campaignInterest: "EVERYTHING" });
    const response = await request(app).post("/api/v1/inquiries").send(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_FAILED");
    const paths = (response.body.error.details as Array<{ path: string }>).map((issue) => issue.path);
    expect(paths).toEqual(expect.arrayContaining(["email", "name", "campaignInterest"]));
    expect(await prisma.inquiry.count({ where: { submissionKey: body.submissionKey } })).toBe(0);
  });

  it("keeps the inquiry list for administrators only", async () => {
    const anonymous = await request(app).get("/api/v1/admin/inquiries");
    expect(anonymous.status).toBe(401);

    const creator = request.agent(app);
    await creator.post("/api/v1/auth/login").send({ email: "creator1@clipx.test", password: "Demo#12345" });
    expect((await creator.get("/api/v1/admin/inquiries")).status).toBe(403);

    const admin = request.agent(app);
    await admin.post("/api/v1/auth/login").send({ email: "admin@clipx.test", password: "Demo#12345" });
    const list = await admin.get("/api/v1/admin/inquiries");
    expect(list.status).toBe(200);
    expect(list.body.data.items[0]).not.toHaveProperty("submissionKey");
  });
});
