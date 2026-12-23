# Phase 6 — Pilot Readiness & Validation Runbook

## 1. Automated Verification Results (Executed)

### 1.1 Multi-Candidate Simulation & Stress (`tests/phase6/simulation-stress.mjs`)
Executed against live Node.js API (`:4000`), Socket.IO, MongoDB (`:27017`), and FastAPI AI Engine (`:8000`):
- **10 concurrent candidates**: `10/10` HTTP `200`, `10/10` Socket.IO, `0` 5xx, `p50=56ms`, `p95=65.5ms`
- **25 concurrent candidates**: `25/25` HTTP `200`, `25/25` Socket.IO, `0` 5xx, `p50=112.3ms`, `p95=129.6ms`
- **50 concurrent candidates**: `50/50` HTTP `200`, `50/50` Socket.IO, `0` 5xx, `p50=216.1ms`, `p95=269.7ms`
- **100 concurrent candidates**: `100/100` HTTP `200`, `100/100` Socket.IO, `0` 5xx, `p50=337.5ms`, `p95=401.5ms`
- **AI Frame Inference Stress**:
  - `5` concurrent frames: `5/5` ok, `p50=109.5ms`, `p95=110.1ms`
  - `10` concurrent frames: `10/10` ok, `p50=59.1ms`, `p95=63ms`
  - `20` concurrent frames: `20/20` ok, `p50=74.1ms`, `p95=79.4ms`
- **Process Memory**: `129.64 MB` -> `174.47 MB` RSS across 230 requests, `0` 5xx errors.

### 1.2 AI Accuracy & Latency Benchmark (`services/ai-engine/tests/benchmark_ai.py`)
*Note: Measured on a controlled synthetic benchmark dataset (dark/lit frames, silent/voiced 16 kHz PCM). Real-world accuracy across diverse lighting, skin tones, glasses, and camera angles must be validated during the human pilot.*
- **Camera Quality Failure Detection**: `TPR=1.00`, `FPR=0.00`, `FNR=0.00`
- **Audio VAD**: `TPR=1.00`, `FPR=0.00`, `FNR=0.00`
- **Frame Pipeline Latency**: `mean=11.05ms`, `p95=9.88ms`
- **Audio VAD Latency**: `mean=0.91ms`, `p95=0.84ms`

### 1.3 Extended Security & Desktop Hardening (`tests/security/phase6.pentest.mjs`)
- Malformed ObjectId / API abuse handled cleanly (`400 INVALID_ID`, `0` unhandled rejections).
- Unauthenticated `/evidence` (`401`), unsigned `/evidence/:id/content` (`403`), and candidate role access (`403`) blocked.
- Cross-session submission blocked (`403`/`404`).
- Electron desktop security flags verified (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `timingSafeEqual`).

## 2. Controlled Human Pilot Checklist (Manual Field Execution)
1. **Participant Consent & Privacy Disclosure**: Present configurable Privacy Notice before camera/mic activation; record consent acknowledgment.
2. **Hardware & Network Matrix**:
   - Test across integrated laptop webcams, external USB webcams (720p/1080p), and varying microphones.
   - Test under throttled profiles (3G / Slow 4G / intermittent offline) for both Web and Electron Desktop clients.
3. **Disaster Recovery Drill**:
   - Run `node scripts/backup-restore.mjs --verify-restore` prior to pilot start and after pilot completion.
   - Monitor `/readyz` and `/metrics` throughout the pilot window.
4. **Post-Pilot Review**: Collect candidate and invigilator feedback, review false-positive rates on human-reviewed incidents, and tune `MonitoringPolicy` thresholds before full rollout.
