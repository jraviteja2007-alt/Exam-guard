# Testing & Quality Assurance

## Automated Test Suites
1. **Python AI Engine (`services/ai-engine/tests/test_ai_engine.py`)**:
   ```powershell
   cd services/ai-engine
   .\.venv\Scripts\pytest.exe -v
   ```
   Verifies `/health`, `/api/v1/models`, blank-frame technical-failure isolation, textured no-face classification, and speech-band VAD vs silence.

2. **Backend API Core Services (`services/api/src/api.test.ts`)**:
   ```powershell
   pnpm test:api
   ```
   Verifies expiring evidence token signatures, deterministic offline package HMACs, MCQ/MSQ/Numerical/negative-marking evaluation, and isolated coding sandbox execution.

3. **End-to-End Playwright (`tests/e2e/examguard.spec.ts`)**:
   Requires API (`4000`) and Web (`5173`) running with seeded database:
   ```powershell
   npx playwright test
   ```
