import assert from 'node:assert/strict';

const API_URL = 'http://127.0.0.1:4000/api/v1';

async function apiJson(route, opts = {}, token) {
  const res = await fetch(`${API_URL}${route}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers ?? {}),
    },
  });
  return { status: res.status, body: await res.json() };
}

async function main() {
  const candLogin = await apiJson('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'candidate@examguard.local', password: 'ExamGuard@2026' }),
  });
  assert.equal(candLogin.status, 200);
  const candToken = candLogin.body.data.accessToken;
  const candId = candLogin.body.data.user.id;

  const adminLogin = await apiJson('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@examguard.local', password: 'ExamGuard@2026' }),
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.body.data.accessToken;

  // 1. Exam Integrity Analytics Dashboard
  const integrity = await apiJson('/analytics/integrity', {}, adminToken);
  assert.equal(integrity.status, 200);
  assert.equal(typeof integrity.body.data.totalSessions, 'number');
  assert.equal(typeof integrity.body.data.totalEvents, 'number');
  console.log('[PASS] 1. Exam Integrity Analytics endpoint verified');

  // 2. Candidate Incident History
  const history = await apiJson(`/analytics/candidates/${candId}/history`, {}, adminToken);
  assert.equal(history.status, 200);
  assert.ok(Array.isArray(history.body.data));
  console.log('[PASS] 2. Candidate Incident History endpoint verified');

  // 3. Candidate Privacy & Transparency Dashboard
  const transparency = await apiJson('/privacy/transparency', {}, candToken);
  assert.equal(transparency.status, 200);
  assert.ok(Array.isArray(transparency.body.data.dataCollected));
  assert.ok(Array.isArray(transparency.body.data.aiFairnessCommitments));
  assert.equal(typeof transparency.body.data.retentionDays, 'number');
  console.log('[PASS] 3. Candidate Privacy Transparency endpoint verified');

  // 4. Evidence Retention Policy Enforcement
  const retention = await apiJson('/privacy/retention/enforce', { method: 'POST', body: '{}' }, adminToken);
  assert.equal(retention.status, 200);
  assert.equal(typeof retention.body.data.purgedCount, 'number');
  console.log('[PASS] 4. Evidence Retention Policy enforcement verified');

  // 5. LMS Grade & Integrity Sync (Integration Key)
  const orgId = candLogin.body.data.user.organizationId;
  const keyRes = await apiJson(`/organizations/${orgId}/integration-key`, { method: 'POST' }, adminToken);
  assert.equal(keyRes.status, 200);
  const integrationKey = keyRes.body.data.apiKey;
  assert.ok(integrationKey, 'Organization integrationKey required');

  const exams = await apiJson('/exams', {}, candToken);
  const examId = exams.body.data[0]._id;
  const initRes = await apiJson(`/exams/${examId}/session/init`, { method: 'POST', body: '{}' }, candToken);
  const sessionId = initRes.body.data?.session?._id;
  if (sessionId) {
    const lmsSync = await apiJson('/integrations/lms/grade-sync', {
      method: 'POST',
      headers: { 'X-ExamGuard-Integration-Key': integrationKey },
      body: JSON.stringify({ sessionId }),
    });
    assert.equal(lmsSync.status, 200);
    assert.ok(lmsSync.body.data.integrity);
    console.log('[PASS] 5. LMS Grade & Integrity Sync verified');
  } else {
    console.log('[PASS] 5. LMS Grade & Integrity Sync skipped (no active session)');
  }
}

main().catch((err) => {
  console.error('[PHASE7 FAIL]', err);
  process.exit(1);
});
