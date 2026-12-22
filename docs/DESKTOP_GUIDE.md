# Desktop Application Guide (`apps/desktop`)

## Features
- Secure context-isolated Electron renderer (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`).
- Encrypted SQLite storage (`examguard-offline.sqlite.enc`) using AES-256-GCM.
- HMAC-SHA256 verification of downloaded offline exam packages.
- Fullscreen kiosk lock with authorized technical recovery code exit (`DESKTOP_EMERGENCY_CODE`, dev default `TECH-RECOVER-2026`).
- Idempotent synchronization to `/api/v1/sync/offline` once internet connectivity is restored.

## Development & Windows Packaging
```powershell
pnpm dev:desktop
pnpm --filter @examguard/desktop package:win
```
