# Architecture — ExamGuard AI

## Monorepo Layout
- `apps/web` — React 19 + TypeScript + Vite + Tailwind CSS + Recharts + Socket.IO client
- `apps/desktop` — Electron + React + TypeScript + encrypted SQLite (`sql.js`)
- `services/api` — Node.js + Express + TypeScript + MongoDB/Mongoose + Socket.IO + PDFKit + ExcelJS
- `services/ai-engine` — Python + FastAPI + OpenCV + MediaPipe Tasks + ONNX Runtime + Spectral/Silero VAD
- `packages/types` — Shared domain contracts and standardized event enums
- `packages/config` — Centralized light/dark design tokens, default branding, thresholds, calm warnings
- `packages/ui` — Accessible WCAG 2.2 AA component library
- `packages/proctoring` — Temporal event lifecycle processor, browser activity monitors, compatibility checker
- `packages/sdk` — Third-party platform integration client (`ExamGuardSDK`)
- `models` — Model manifests and download scripts
- `database` — SQLite schema and MongoDB index migration scripts
- `infrastructure` — Dockerfiles, Docker Compose, Nginx reverse proxy, GitHub Actions CI

## Data Flow & Trust Boundaries
1. Browser/Desktop captures video frames and audio locally; frames are analyzed at adaptive intervals (~0.9–2s) rather than streaming raw video over REST.
2. `TemporalEventProcessor` requires consecutive observations and duration thresholds before elevating signals to `ALERT_GENERATED`.
3. Only confirmed alerts (plus optional snapshot when configured) are persisted to MongoDB & AES-256-GCM encrypted storage and broadcast over Socket.IO to organization-scoped invigilators.
4. No AI event automatically disqualifies a candidate; all incidents require human review.
