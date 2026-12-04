import type { NextFunction, Request, Response } from "express";
import { createHash } from "node:crypto";
import { ZodError } from "zod";
import { DomainError } from "@clipx/contracts";
import { prisma } from "@clipx/database";

export function sendData<T>(req: Request, res: Response, data: T, status = 200): void {
  res.status(status).json({
    success: true,
    data,
    meta: { requestId: req.requestId, timestamp: new Date().toISOString() },
  });
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof DomainError) {
    res.status(error.status).json({
      success: false,
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
        requestId: req.requestId,
      },
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_FAILED",
        message: "Check the highlighted fields and try again.",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
        requestId: req.requestId,
      },
    });
    return;
  }

  const maybeCode =
    typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  if (maybeCode === "P2002") {
    res.status(409).json({
      success: false,
      error: {
        code: "VALIDATION_FAILED",
        message: "That record already exists.",
        requestId: req.requestId,
      },
    });
    return;
  }
  if (maybeCode === "P2025") {
    res.status(404).json({
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "The requested record was not found.",
        requestId: req.requestId,
      },
    });
    return;
  }

  console.error(`[api] ${req.requestId} ${req.method} ${req.path}`, error);
  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_ERROR",
      message: "Something went wrong on our side. Try again.",
      requestId: req.requestId,
    },
  });
}

export function idempotency(scope: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const key = req.header("idempotency-key");
      if (!key || key.length < 8 || key.length > 120) {
        res.status(400).json({
          success: false,
          error: {
            code: "VALIDATION_FAILED",
            message: "A valid Idempotency-Key header is required for this action.",
            requestId: req.requestId,
          },
        });
        return;
      }

      const requestHash = createHash("sha256")
        .update(JSON.stringify({ body: req.body ?? {}, path: req.path }))
        .digest("hex");

      const existing = await prisma.idempotencyRecord.findUnique({
        where: { key_scope: { key, scope } },
      });

      if (existing) {
        if (existing.requestHash !== requestHash) {
          res.status(409).json({
            success: false,
            error: {
              code: "IDEMPOTENCY_CONFLICT",
              message: "This idempotency key was used with a different request.",
              requestId: req.requestId,
            },
          });
          return;
        }
        res.status(existing.responseStatus).json(existing.responseBody);
        return;
      }

      req.idempotency = { key, scope, requestHash };
      const originalJson = res.json.bind(res);
      res.json = (body: unknown) => {
        if (res.statusCode < 400) {
          void prisma.idempotencyRecord
            .create({
              data: {
                key,
                scope,
                requestHash,
                responseStatus: res.statusCode,
                responseBody: body as object,
              },
            })
            .catch(() => undefined);
        }
        return originalJson(body);
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}
