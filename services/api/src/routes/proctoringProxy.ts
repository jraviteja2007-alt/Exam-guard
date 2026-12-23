import { Router, type Request, type Response } from 'express';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { fail, ok } from '../middleware/http.js';

export const proctoringProxyRouter = Router();

async function forwardToAiEngine(path: string, body: unknown): Promise<unknown> {
  const res = await fetch(`${env.AI_ENGINE_URL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-ExamGuard-Internal-Key': env.AI_INTERNAL_API_KEY,
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      typeof (json as { detail?: string }).detail === 'string'
        ? (json as { detail: string }).detail
        : `AI Engine returned HTTP ${res.status}`,
    ) as Error & { statusCode?: number };
    err.statusCode = res.status;
    throw err;
  }
  return json;
}

proctoringProxyRouter.get('/proctoring/health', requireAuth, async (_req: Request, res: Response) => {
  try {
    const r = await fetch(`${env.AI_ENGINE_URL}/health`);
    const json = await r.json();
    ok(res, json);
  } catch {
    fail(res, 503, 'AI_UNAVAILABLE', 'AI proctoring engine is unreachable.');
  }
});

proctoringProxyRouter.post('/proctoring/calibrate', requireAuth, async (req: Request, res: Response) => {
  const data = await forwardToAiEngine('/api/v1/calibrate', req.body);
  ok(res, data);
});

proctoringProxyRouter.post('/proctoring/analyze/frame', requireAuth, async (req: Request, res: Response) => {
  const data = await forwardToAiEngine('/api/v1/analyze/frame', req.body);
  ok(res, data);
});

proctoringProxyRouter.post('/proctoring/analyze/audio', requireAuth, async (req: Request, res: Response) => {
  const data = await forwardToAiEngine('/api/v1/analyze/audio', req.body);
  ok(res, data);
});
