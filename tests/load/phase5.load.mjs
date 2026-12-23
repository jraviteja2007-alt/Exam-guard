import assert from 'node:assert/strict';

const BASE_URL = 'http://127.0.0.1:4000';
const API_URL = `${BASE_URL}/api/v1`;

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function runBurst(label, count, fn) {
  const latencies = [];
  let ok = 0;
  let err5xx = 0;
  const started = performance.now();

  await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const t0 = performance.now();
      const status = await fn(i);
      latencies.push(performance.now() - t0);
      if (status >= 200 && status < 400) ok += 1;
      if (status >= 500) err5xx += 1;
    }),
  );

  const elapsedMs = performance.now() - started;
  latencies.sort((a, b) => a - b);
  const rps = Math.round((count / (elapsedMs / 1000)) * 10) / 10;
  const p50 = Math.round(percentile(latencies, 50) * 10) / 10;
  const p95 = Math.round(percentile(latencies, 95) * 10) / 10;

  console.log(`[LOAD] ${label}: ${ok}/${count} ok | 5xx=${err5xx} | ${rps} req/s | p50=${p50}ms | p95=${p95}ms`);
  assert.equal(err5xx, 0, `${label} produced 5xx errors`);
  assert.equal(ok, count, `${label} had non-2xx responses`);
}

async function main() {
  // Burst 1: Health & Readiness probes
  await runBurst('GET /health (200 concurrent)', 200, async () => {
    const r = await fetch(`${BASE_URL}/health`);
    return r.status;
  });

  // Burst 2: Public branding
  await runBurst('GET /api/v1/public/branding (100 concurrent)', 100, async () => {
    const r = await fetch(`${API_URL}/public/branding`);
    return r.status;
  });

  // Burst 3: Authenticated concurrent MongoDB-backed exam reads
  const loginRes = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'candidate@examguard.local', password: 'ExamGuard@2026' }),
  });
  assert.equal(loginRes.status, 200);
  const token = (await loginRes.json()).data.accessToken;

  await runBurst('GET /api/v1/exams (60 concurrent authenticated DB reads)', 60, async () => {
    const r = await fetch(`${API_URL}/exams`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return r.status;
  });

  // Verify /metrics & /readyz reflect activity
  const readyRes = await fetch(`${BASE_URL}/readyz`);
  assert.equal(readyRes.status, 200);
  const readyBody = await readyRes.json();
  assert.equal(readyBody.mongo, 'connected');

  const metricsRes = await fetch(`${BASE_URL}/metrics`);
  assert.equal(metricsRes.status, 200);
  const metricsBody = await metricsRes.json();
  assert.ok(metricsBody.totalRequests >= 360, 'Metrics must track processed requests');
  assert.equal(metricsBody.status5xx, 0, 'Metrics must report 0 server errors');
  console.log(`[PASS] Load test & observability verified (totalRequests=${metricsBody.totalRequests}, rss=${metricsBody.memoryRssMb}MB)`);
}

main().catch((err) => {
  console.error('[LOAD TEST FAIL]', err);
  process.exit(1);
});
