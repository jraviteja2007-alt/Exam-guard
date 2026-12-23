import type { NextFunction, Request, Response } from 'express';

function stripDollarKeys(obj: unknown): unknown {
  if (Array.isArray(obj)) {
    return obj.map(stripDollarKeys);
  }
  if (obj !== null && typeof obj === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (k.startsWith('$') || k.includes('.')) {
        continue;
      }
      clean[k] = stripDollarKeys(v);
    }
    return clean;
  }
  return obj;
}

/**
 * Prevents MongoDB NoSQL operator injection ($gt, $ne, $where, etc.) in JSON bodies and query params.
 */
export function sanitizeNoSql(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = stripDollarKeys(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    for (const key of Object.keys(req.query)) {
      if (key.startsWith('$') || key.includes('.')) {
        delete req.query[key];
      }
    }
  }
  next();
}
