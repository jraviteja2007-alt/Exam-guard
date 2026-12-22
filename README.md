# ExamGuard AI

**Intelligent Monitoring. Trusted Assessments.**

ExamGuard AI is an independent, full-stack, AI-assisted secure examination and real-time invigilation platform built with a multi-tenant TypeScript/React/Node.js/MongoDB monorepo, a modular Python FastAPI computer-vision & audio VAD engine, and an Electron offline desktop client.

## Architecture Modules

- **Module A — Examination Management Platform**: Question bank (8 types including sandboxed JS/Python coding), scheduling, candidate onboarding & calibration, TCS iON-style distraction-free delivery, server-authoritative timing, autosave, evaluation, and PDF/CSV/Excel reporting.
- **Module B — Independent AI Proctoring Engine & SDK**: Modular FastAPI CV/VAD service (`services/ai-engine`), browser telemetry & temporal smoothing engine (`packages/proctoring`), and third-party integration SDK (`packages/sdk`).
- **Offline & Hybrid Desktop Client**: Context-isolated Electron app (`apps/desktop`) with encrypted SQLite (`sql.js` + AES-256-GCM), HMAC-signed exam packages, kiosk controls, and idempotent synchronization.

## Quick Start

1. Copy `.env.example` to `.env` and set secrets and MongoDB URI.
2. Install Node workspace dependencies: `pnpm install`
3. Install Python AI dependencies in `services/ai-engine/.venv` using `pip install -r services/ai-engine/requirements.txt`
4. Seed development data: `pnpm seed`
5. Start services:
   - API: `pnpm dev:api` (port `4000`)
   - AI Engine: `cd services/ai-engine && .\.venv\Scripts\uvicorn app.main:app --port 8000`
   - Web App: `pnpm dev:web` (port `5173`)

## Documentation Index

See [`docs/`](./docs) for complete architecture, setup, API reference, database schema, AI engine, model licenses, monitoring policies, security, privacy, testing, deployment, user/admin/desktop guides, limitations, and implementation status.
