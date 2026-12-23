import type { NextFunction, Request, Response, Router } from 'express';
import { ZodError, type ZodSchema } from 'zod';

/**
 * Wraps all async route handlers on an Express 4 Router so rejected promises
 * forward to `errorHandler` instead of hanging the HTTP connection.
 */
export function wrapRouterAsync(router: Router): Router {
  const stack = (router as unknown as { stack?: Array<{ route?: { stack?: Array<{ handle: Function }> } }> }).stack;
  if (!Array.isArray(stack)) return router;
  for (const layer of stack) {
    if (!layer.route?.stack) continue;
    for (const routeLayer of layer.route.stack) {
      const orig = routeLayer.handle;
      if (orig.length < 4) {
        routeLayer.handle = function wrapped(req: Request, res: Response, next: NextFunction) {
          Promise.resolve(orig(req, res, next)).catch(next);
        };
      }
    }
  }
  return router;
}

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request payload failed validation.',
          details: parsed.error.flatten(),
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid input data.',
        details: err.flatten(),
      },
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (typeof err === 'object' && err !== null && (err as { name?: string }).name === 'CastError') {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_ID',
        message: 'Invalid identifier format.',
      },
      timestamp: new Date().toISOString(),
    });
    return;
  }

  const status =
    typeof err === 'object' && err !== null && 'statusCode' in err && typeof err.statusCode === 'number'
      ? err.statusCode
      : 500;

  const message =
    status < 500 && err instanceof Error
      ? err.message
      : 'An unexpected internal error occurred. Please contact support if this persists.';

  if (status >= 500) {
    console.error('[ExamGuard API Error]', err);
  }

  res.status(status).json({
    success: false,
    error: {
      code: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
      message,
    },
    timestamp: new Date().toISOString(),
  });
}

export function ok<T>(res: Response, data: T, statusCode = 200): void {
  res.status(statusCode).json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export function fail(res: Response, statusCode: number, code: string, message: string, details?: unknown): void {
  res.status(statusCode).json({
    success: false,
    error: { code, message, details },
    timestamp: new Date().toISOString(),
  });
}
