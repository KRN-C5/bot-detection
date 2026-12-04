import express, { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DomainError } from "@clipx/contracts";
import { asyncRoute, param, requireAuth, requirePermission } from "../http/context.js";
import { sendData } from "../http/errors.js";

/**
 * Campaign cover uploads.
 *
 * The file type is decided by the bytes, never by the name or the declared content type.
 * Only PNG, JPEG and WebP are accepted (no SVG: it can carry script). Files get a random
 * name, are served with nosniff from a path that cannot be chosen by the uploader, and
 * are capped at 4 MB. Local disk is the development store; production should point
 * UPLOAD_DIR at a mounted volume or swap this module for object storage.
 */
const MAX_BYTES = 4 * 1024 * 1024;
const ROOT = process.env.UPLOAD_DIR ?? path.resolve(fileURLToPath(new URL("../../../../data/uploads", import.meta.url)));
export const UPLOAD_URL_PATTERN = /^\/api\/v1\/uploads\/[a-f0-9]{32}\.(png|jpg|webp)$/;

function sniff(buffer: Buffer): { ext: "png" | "jpg" | "webp"; mime: string } | null {
  if (buffer.length < 12) return null;
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: "png", mime: "image/png" };
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return { ext: "webp", mime: "image/webp" };
  return null;
}

export function uploadsRouter(): Router {
  const router = Router();
  const limiter = rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: true, legacyHeaders: false });

  router.post(
    "/cover",
    limiter,
    requireAuth,
    requirePermission("campaign:create"),
    express.raw({ type: ["image/png", "image/jpeg", "image/webp", "application/octet-stream"], limit: MAX_BYTES }),
    asyncRoute(async (req, res) => {
      const body: unknown = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) throw new DomainError("VALIDATION_FAILED", "Choose a PNG, JPG or WebP image.");
      const kind = sniff(body);
      if (!kind) throw new DomainError("VALIDATION_FAILED", "Only PNG, JPG and WebP images are accepted.");
      const name = `${randomUUID().replaceAll("-", "")}.${kind.ext}`;
      await mkdir(ROOT, { recursive: true });
      await writeFile(path.join(ROOT, name), body, { flag: "wx", mode: 0o644 });
      sendData(req, res, { url: `/api/v1/uploads/${name}`, bytes: body.length, type: kind.mime }, 201);
    }),
  );

  router.get("/:name", (req, res) => {
    const name = param(req, "name");
    if (!/^[a-f0-9]{32}\.(png|jpg|webp)$/.test(name)) {
      res.status(404).end();
      return;
    }
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("content-security-policy", "default-src 'none'");
    res.setHeader("cross-origin-resource-policy", "same-site");
    res.sendFile(name, { root: ROOT, maxAge: "365d", immutable: true, dotfiles: "deny" }, (error) => {
      if (error && !res.headersSent) res.status(404).end();
    });
  });

  return router;
}
