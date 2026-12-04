import type { Response } from "express";
import type { Env } from "@clipx/config";

export function setSessionCookies(env: Env, res: Response, tokens: { accessToken: string; refreshToken: string; csrfToken: string }): void {
  const secure = env.COOKIE_SECURE;

  res.cookie("clipx_at", tokens.accessToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: env.ACCESS_TOKEN_TTL_SECONDS * 1000,
  });

  res.cookie("clipx_rt", tokens.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/api/v1/auth",
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400_000,
  });

  res.cookie("clipx_csrf", tokens.csrfToken, {
    httpOnly: false,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400_000,
  });
}

export function clearSessionCookies(res: Response): void {
  res.clearCookie("clipx_at", { path: "/" });
  res.clearCookie("clipx_rt", { path: "/api/v1/auth" });
  res.clearCookie("clipx_csrf", { path: "/" });
}
