import { expect, type BrowserContext } from "@playwright/test";

export const DEMO_PASSWORD = "Demo#12345";

type Cookies = Awaited<ReturnType<BrowserContext["cookies"]>>;
const sessions = new Map<string, { cookies: Cookies; user: { id: string; email: string; isAdmin: boolean; roles: string[] } }>();

/**
 * Sign in through the API so the browser context carries the session cookies. The login
 * endpoint is rate limited (12 a minute), so each account signs in once per run and later
 * tests reuse its cookies.
 */
export async function signInAs(context: BrowserContext, email: string) {
  const cached = sessions.get(email);
  if (cached) {
    await context.addCookies(cached.cookies);
    return cached.user;
  }
  const response = await context.request.post("/api/v1/auth/login", {
    data: { email, password: DEMO_PASSWORD },
  });
  expect(response.ok(), `login failed for ${email}: ${response.status()}`).toBeTruthy();
  const body = (await response.json()) as {
    data: { user: { id: string; email: string; isAdmin: boolean; roles: string[] } };
  };
  sessions.set(email, { cookies: await context.cookies(), user: body.data.user });
  return body.data.user;
}

export const accounts = {
  creator: "creator1@clipx.test",
  brand: "brand@clipx.test",
  admin: "admin@clipx.test",
  finance: "finance@clipx.test",
} as const;
