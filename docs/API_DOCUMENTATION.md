# API Documentation (`/api/v1`)

Machine-readable OpenAPI summary is served at `GET /api/v1/openapi.json`.

## Authentication (`/api/v1/auth`)
- `POST /auth/login` — Authenticate email/password (+ optional `mfaCode`), returns JWT `accessToken`, `refreshToken`, `user`, `organization`.
- `POST /auth/register` — Candidate self-registration scoped by `organizationSlug`.
- `POST /auth/refresh` — Issue fresh `accessToken` using `refreshToken`.
- `POST /auth/logout` — Revoke refresh token version and log audit event.
- `POST /auth/password-reset/request` & `/password-reset/confirm`
- `GET /auth/me` — Retrieve authenticated profile and organization branding.

## Organizations, Users & Centres
- `GET /public/branding?org=<slug>`
- `GET/POST /organizations`, `PATCH /organizations/:id/branding`, `POST /organizations/:id/integration-key`
- `GET/POST /centres`
- `GET/POST /users`, `PATCH /users/:id/status`

## Question Bank, Policies & Examinations
- `GET/POST /questions`, `PUT/DELETE /questions/:id`, `POST /questions/:id/duplicate`, `POST /questions/bulk-import`
- `GET/POST /policies`, `PUT /policies/:id` (auto-versions policy)
- `GET/POST /exams`, `GET/PATCH /exams/:id`, `PATCH /exams/:id/status`, `GET /exams/:id/offline-package`

## Sessions, Answers, Coding & Offline Sync
- `POST /exams/:examId/session/init`
- `POST /sessions/:id/acknowledge`, `POST /sessions/:id/calibrate`, `POST /sessions/:id/start`
- `PUT /sessions/:id/answers`, `POST /sessions/:id/code/run`, `POST /sessions/:id/heartbeat`, `POST /sessions/:id/submit`
- `POST /sessions/:id/control` (PAUSE / RESUME / ADD_TIME with required audit `reason`)
- `POST /sync/offline` (idempotent via `idempotencyKey`)

## Monitoring, Evidence, Reports & SDK
- `POST /monitoring/events`, `GET /monitoring/events`, `PATCH /monitoring/events/:eventId/review`
- `GET /monitoring/command-centre`, `POST /monitoring/sessions/:sessionId/message`
- `POST /integrations/events` (authenticated via `X-ExamGuard-Integration-Key`)
- `GET /evidence`, `GET /evidence/:evidenceId/content?token=<signed>`
- `GET /reports/session/:sessionId?format=json|pdf|csv|xlsx`
- `GET /analytics/overview`, `GET/POST /devices`, `PATCH /devices/:deviceId/revoke`, `GET /audit-logs`, `GET /notifications`
