# Deployment Guide

## Docker Compose Stack
`infrastructure/docker-compose.yml` provisions:
- `mongodb` (MongoDB 8.0)
- `redis` (Redis 7)
- `minio` (S3-compatible evidence object storage)
- `ai-engine` (FastAPI CV/VAD service on port `8000`)
- `api` (Node.js/Express + Socket.IO on port `4000`)
- `web` (Nginx serving built React SPA and proxying `/api/` + `/socket.io/` on port `8080`)

```powershell
cd infrastructure
docker compose up --build -d
```

## Production Hardening Checklist
- Terminate TLS/HTTPS at load balancer or Nginx with valid certificates.
- Replace all `change-me-*` secrets in `.env` with KMS/vault-managed keys.
- Configure `STORAGE_DRIVER=s3` with encrypted MinIO/S3 bucket policies and lifecycle retention rules.
- Download verified model weights (`models/download_models.py`) and verify license compliance (`docs/MODEL_LICENSES.md`).
