import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const requireFromWeb = createRequire(path.resolve(import.meta.dirname, '../../apps/web/package.json'));
const { io } = requireFromWeb('socket.io-client');

const BASE_URL = 'http://127.0.0.1:4000';
const API_URL = `${BASE_URL}/api/v1`;

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC';

function p95(sorted) {
  if (sorted.length === 0) return 0;
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(0.95 * sorted.length))] * 10) / 10;
}

function p50(sorted) {
  if (sorted.length === 0) return 0;
  return Math.round(sorted[Math.floor(0.5 * sorted.length)] * 10) / 10;
}

async function simulateTier(concurrency, token) {
  const latencies = [];
  let ok = 0;
  let err5xx = 0;

  // Connect concurrent Socket.IO clients + issue concurrent exam & branding API calls
  const sockets = [];
  const tStart = performance.now();

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      const s = io(BASE_URL, { auth: { token }, transports: ['websocket'], reconnection: false });
      sockets.push(s);

      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 3000);
        s.on('connect', () => {
          clearTimeout(timer);
          resolve();
        });
        s.on('connect_error', () => {
          clearTimeout(timer);
          resolve();
        });
      });

      const t0 = performance.now();
      const res = await fetch(`${API_URL}/exams`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      latencies.push(performance.now() - t0);
      if (res.status === 200) ok += 1;
      if (res.status >= 500) err5xx += 1;
    }),
  );

  const elapsedMs = Math.round(performance.now() - tStart);
  const connectedSockets = sockets.filter((s) => s.connected).length;
  for (const s of sockets) s.close();

  latencies.sort((a, b) => a - b);
  console.log(
    `[SIM ${String(concurrency).padStart(3)} candidates] HTTP=${ok}/${concurrency} Sockets=${connectedSockets}/${concurrency} 5xx=${err5xx} elapsed=${elapsedMs}ms p50=${p50(latencies)}ms p95=${p95(latencies)}ms`,
  );
  assert.equal(err5xx, 0, `Tier ${concurrency} had 5xx errors`);
  assert.equal(ok, concurrency, `Tier ${concurrency} had non-200 API responses`);
  assert.equal(connectedSockets, concurrency, `Tier ${concurrency} had failed Socket.IO connections`);
}

async function stressAiInference(concurrency, token) {
  const latencies = [];
  let ok = 0;
  let err5xx = 0;
  const tStart = performance.now();

  await Promise.all(
    Array.from({ length: concurrency }, async (_, i) => {
      const t0 = performance.now();
      const res = await fetch(`${API_URL}/proctoring/analyze/frame`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ session_id: `stress-${concurrency}-${i}`, frame_base64: TINY_PNG }),
      });
      latencies.push(performance.now() - t0);
      if (res.status === 200) ok += 1;
      if (res.status >= 500) err5xx += 1;
    }),
  );

  latencies.sort((a, b) => a - b);
  console.log(
    `[AI STRESS ${String(concurrency).padStart(2)} frames] ok=${ok}/${concurrency} 5xx=${err5xx} elapsed=${Math.round(performance.now() - tStart)}ms p50=${p50(latencies)}ms p95=${p95(latencies)}ms`,
  );
  assert.equal(err5xx, 0);
  assert.equal(ok, concurrency);
}

async function main() {
  const loginRes = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'candidate@examguard.local', password: 'ExamGuard@2026' }),
  });
  assert.equal(loginRes.status, 200);
  const token = (await loginRes.json()).data.accessToken;

  const beforeMetrics = await (await fetch(`${BASE_URL}/metrics`)).json();

  for (const tier of [10, 25, 50, 100]) {
    await simulateTier(tier, token);
  }

  for (const aiTier of [5, 10, 20]) {
    await stressAiInference(aiTier, token);
  }

  const afterMetrics = await (await fetch(`${BASE_URL}/metrics`)).json();
  console.log(
    `[PASS] Phase 6 Simulation & Stress complete | rssBefore=${beforeMetrics.memoryRssMb}MB rssAfter=${afterMetrics.memoryRssMb}MB totalRequests=${afterMetrics.totalRequests} 5xx=${afterMetrics.status5xx}`,
  );
  assert.equal(afterMetrics.status5xx, 0);
}

main().catch((err) => {
  console.error('[SIMULATION FAIL]', err);
  process.exit(1);
});
