import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';

const requireFromWeb = createRequire(path.resolve(import.meta.dirname, '../../apps/web/package.json'));
const { io } = requireFromWeb('socket.io-client');

const API_URL = 'http://127.0.0.1:4000/api/v1';
const SOCKET_URL = 'http://127.0.0.1:4000';
const WEB_URL = 'http://127.0.0.1:5173';

// 1x1 valid PNG base64
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC';

async function apiJson(path, opts = {}, token) {
  const res = await fetch(`${API_URL}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers ?? {}),
    },
  });
  const body = await res.json();
  return { status: res.status, body };
}

async function main() {
  // 1. Web -> API communication
  const webRes = await fetch(WEB_URL);
  assert.equal(webRes.status, 200, 'Web dev server should return 200');
  const branding = await apiJson('/public/branding');
  assert.equal(branding.status, 200);
  assert.ok(branding.body.data.branding.appName);
  console.log('[PASS] 1. Web -> API communication');

  // Login Candidate, Invigilator, Admin
  const candLogin = await apiJson('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'candidate@examguard.local', password: 'ExamGuard@2026' }),
  });
  assert.equal(candLogin.status, 200);
  const candToken = candLogin.body.data.accessToken;
  const orgId = candLogin.body.data.user.organizationId;

  const invigLogin = await apiJson('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'invigilator@examguard.local', password: 'ExamGuard@2026' }),
  });
  assert.equal(invigLogin.status, 200);
  const invigToken = invigLogin.body.data.accessToken;

  const adminLogin = await apiJson('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@examguard.local', password: 'ExamGuard@2026' }),
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.body.data.accessToken;

  // 2. API -> AI Engine communication via authenticated proxy
  const aiHealth = await apiJson('/proctoring/health', {}, candToken);
  assert.equal(aiHealth.status, 200);
  assert.equal(aiHealth.body.data.status, 'ok');

  const frameRes = await apiJson(
    '/proctoring/analyze/frame',
    {
      method: 'POST',
      body: JSON.stringify({ session_id: 'int-test', frame_base64: TINY_PNG }),
    },
    candToken,
  );
  assert.equal(frameRes.status, 200);
  assert.equal(frameRes.body.data.quality.is_technical_failure, true);
  console.log('[PASS] 2. API -> AI Engine authenticated proxy communication');

  // 3. AI -> Invigilator real-time Socket.IO alerts
  const examsRes = await apiJson('/exams', {}, candToken);
  const exam = examsRes.body.data[0];
  assert.ok(exam, 'Seeded active exam must exist');

  const initRes = await apiJson(
    `/exams/${exam._id}/session/init`,
    { method: 'POST', body: JSON.stringify({ deviceId: 'int-test-web' }) },
    candToken,
  );
  assert.equal(initRes.status, 200);
  const sessionId = initRes.body.data.session._id;

  const socket = io(SOCKET_URL, {
    auth: { token: invigToken },
    transports: ['websocket'],
  });

  const alertReceived = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Timed out waiting for Socket.IO alert')), 5000);
    socket.on('connect', () => {
      socket.emit('join:invigilator', { organizationId: orgId });
    });
    socket.on('monitoring:alert', (payload) => {
      clearTimeout(t);
      resolve(payload);
    });
    socket.on('connect_error', (err) => {
      clearTimeout(t);
      reject(err);
    });
  });

  await new Promise((r) => setTimeout(r, 400));
  const testEventId = `int_evt_${Date.now()}`;
  const evtRes = await apiJson(
    '/monitoring/events',
    {
      method: 'POST',
      body: JSON.stringify({
        eventId: testEventId,
        examId: exam._id,
        sessionId,
        eventType: 'NO_FACE',
        confidence: 0.88,
        durationMs: 5000,
        severity: 'MEDIUM',
        isSimulated: true,
      }),
    },
    candToken,
  );
  assert.equal(evtRes.status, 201);
  const pushedAlert = await alertReceived;
  assert.equal(pushedAlert.event.eventId, testEventId);
  socket.disconnect();
  console.log('[PASS] 3. AI -> Invigilator real-time Socket.IO alert');

  // 4. SDK Integration (org key generation + /integrations/events)
  const badSdk = await apiJson('/integrations/events', { method: 'POST', body: '{}' });
  assert.equal(badSdk.status, 401);

  const keyRes = await apiJson(
    `/organizations/${orgId}/integration-key`,
    { method: 'POST' },
    adminToken,
  );
  assert.equal(keyRes.status, 200);
  const sdkKey = keyRes.body.data.apiKey;

  const sdkEvt = await apiJson('/integrations/events', {
    method: 'POST',
    headers: { 'X-ExamGuard-Integration-Key': sdkKey },
    body: JSON.stringify({
      eventId: `sdk_int_${Date.now()}`,
      examId: exam._id,
      sessionId,
      candidateId: candLogin.body.data.user.id,
      deviceId: 'sdk-partner',
      eventType: 'TAB_SWITCH',
      startTimestamp: new Date().toISOString(),
      confidence: 1.0,
      severity: 'MEDIUM',
      technicalQuality: {
        frameBrightness: 128,
        blurScore: 100,
        fps: 2,
        cameraAvailable: true,
        microphoneAvailable: true,
        networkOnline: true,
        modelLatencyMs: 0,
        isTechnicalFailure: false,
      },
    }),
  });
  assert.equal(sdkEvt.status, 201);
  console.log('[PASS] 4. Third-Party SDK Integration');

  // 5. Web & Desktop exam parity (HMAC-signed offline package + idempotent sync)
  const pkgRes = await apiJson(`/exams/${exam._id}/offline-package`, {}, candToken);
  assert.equal(pkgRes.status, 200);
  const { payload, signature } = pkgRes.body.data;
  const secret = process.env.PACKAGE_SIGNING_SECRET || 'change-me-offline-package-hmac-secret-32-chars';
  const expectedSig = crypto.createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');
  assert.equal(signature, expectedSig, 'Offline package HMAC signature must match');
  assert.ok(payload.questions.some((q) => q.type === 'CODING'), 'Offline package includes CODING parity');

  const syncRes = await apiJson(
    '/sync/offline',
    {
      method: 'POST',
      body: JSON.stringify({
        idempotencyKey: `sync_int_${Date.now()}`,
        deviceId: 'DESK-PARITY-TEST',
        examId: exam._id,
        answers: [],
        events: [],
      }),
    },
    candToken,
  );
  assert.equal(syncRes.status, 201);
  console.log('[PASS] 5. Web & Desktop exam parity (HMAC package + offline sync)');
}

main().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});
