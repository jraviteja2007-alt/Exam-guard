# Database Schema Reference

## Central Database (MongoDB via Mongoose)
All multi-tenant collections enforce `organizationId` scoping and indexes:
- `organizations` — Organization profile, branding config, retentionDays, integrationApiKeyHash.
- `users` — Role (`SUPER_ADMIN`, `ORG_ADMIN`, `EXAMINER`, `INVIGILATOR`, `CANDIDATE`, `TECH_SUPPORT`), bcrypt hash, MFA flags, candidateCode, accommodations, refreshTokenVersion.
- `examcentres` — Physical centres with code, city, capacity.
- `questions` — Multi-type (`MCQ`, `MSQ`, `TRUE_FALSE`, `NUMERICAL`, `SHORT_ANSWER`, `DESCRIPTIVE`, `CODING`, `IMAGE_BASED`), difficulty, marks, negativeMarks, version, archived.
- `monitoringpolicies` — Versioned rules map per `ProctoringEventType`, `continuousRecording: false`, version history.
- `exams` — Mode, status, durationMinutes, start/end windows, policy ref & locked version, questionIds, assignedCandidateIds, assignedInvigilatorIds.
- `examsessions` — Unique `(organizationId, examId, candidateId)`, server-authoritative `startedAt`/`authorizedEndAt`, `answers` map with revisionCount, calibration baseline, identityVerification, acknowledgments, heartbeat.
- `monitoringevents` — Standardized `eventId`, `eventType`, `lifecycleState`, `startTimestamp`, `endTimestamp`, `durationMs`, `confidence`, `evidenceRefs`, `technicalQuality`, `severity`, `priorityScore`, `policyVersion`, `modelVersion`, `reviewStatus`, `reviewHistory`, `syncStatus`.
- `evidenceitems` — Encrypted storageKey, sha256 checksum, mimeType, boundingBoxes, `retentionExpiresAt`.
- `examresults` — Score breakdown, percentage, passed, published, `integrityDetermination`.
- `auditlogs`, `registereddevices`, `notifications`, `syncrecords`.

## Offline Database (SQLite in `apps/desktop`)
Defined in `database/offline.sql` and persisted via AES-256-GCM encryption:
- `offline_packages`, `offline_answers`, `offline_events`, `sync_state`.
