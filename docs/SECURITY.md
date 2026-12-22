# Security Architecture

## Implemented Controls
- **Authentication**: bcrypt password hashing, JWT access/refresh tokens with `refreshTokenVersion` revocation on logout/password reset, optional MFA challenge.
- **Server-Side RBAC & Tenant Isolation**: `requireAuth`, `requireRole`, and `resolveScopedOrgId` enforce role and organization boundaries on every API route.
- **Encrypted Evidence Vault**: Snapshots encrypted at rest via AES-256-GCM (`services/api/src/services/storage.ts`) with SHA-256 integrity hashes and short-lived HMAC-signed retrieval URLs. Tech Support accounts cannot read evidence images.
- **Offline Package Signing**: Offline bundles signed with HMAC-SHA256 and verified before decryption/launch in Electron.
- **Electron Hardening**: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, strict CSP, and validated IPC handlers.
- **HTTP Hardening**: Helmet headers, CORS allowlist, Zod payload validation, and API rate limiting (`express-rate-limit`).
- **Coding Sandbox**: Temporary stripped-env subprocess runner with execution timeout (`timeLimitMs`) and heap limits. For internet-facing untrusted code at scale, deploy container/microVM isolation (e.g. gVisor/Firecracker).
