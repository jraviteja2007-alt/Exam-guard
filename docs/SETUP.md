# Setup Guide

## Prerequisites
- Node.js >= 20
- pnpm >= 9
- Python 3.11+ (verified on Python 3.14.5)
- MongoDB 7.0 / 8.x (local or Docker)

## Installation Commands
```powershell
# 1. Configure environment
Copy-Item .env.example .env

# 2. Install Node workspace dependencies
pnpm install

# 3. Build shared packages
pnpm build:packages

# 4. Create Python virtual environment and install AI dependencies
python -m venv services/ai-engine/.venv
.\services\ai-engine\.venv\Scripts\pip install -r services/ai-engine/requirements.txt

# 5. (Optional) Download Apache-2.0 / MIT AI model weights
.\services\ai-engine\.venv\Scripts\python models/download_models.py

# 6. Seed development database
pnpm seed
```

## Running Locally
- **Backend API**: `pnpm dev:api` (`http://localhost:4000`)
- **AI Engine**: `cd services/ai-engine; .\.venv\Scripts\uvicorn app.main:app --reload --port 8000`
- **Web Frontend**: `pnpm dev:web` (`http://localhost:5173`)
- **Desktop Client**: `pnpm dev:desktop`
