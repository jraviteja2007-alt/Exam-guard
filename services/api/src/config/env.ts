import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().default(Number(process.env.PORT) || 4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/examguard_ai'),
  JWT_ACCESS_SECRET: z.string().min(16).default('examguard-dev-access-secret-key-change-in-prod'),
  JWT_REFRESH_SECRET: z.string().min(16).default('examguard-dev-refresh-secret-key-change-in-prod'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  EVIDENCE_SIGNING_SECRET: z.string().min(16).default('examguard-dev-evidence-signing-secret-key'),
  PACKAGE_SIGNING_SECRET: z.string().min(16).default('examguard-dev-package-hmac-secret-key'),
  ENCRYPTION_KEY_HEX: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  LOCAL_STORAGE_PATH: z.string().default('../../storage/evidence'),
  AI_ENGINE_URL: z.string().default('http://127.0.0.1:8000'),
  AI_INTERNAL_API_KEY: z.string().default('examguard-dev-internal-ai-key'),
});

export const env = envSchema.parse(process.env);

if (env.NODE_ENV === 'production') {
  const weakSecrets = [
    env.JWT_ACCESS_SECRET,
    env.JWT_REFRESH_SECRET,
    env.EVIDENCE_SIGNING_SECRET,
    env.PACKAGE_SIGNING_SECRET,
  ].some((s) => s.includes('dev') || s.includes('change-me'));

  if (weakSecrets || env.ENCRYPTION_KEY_HEX === '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef') {
    throw new Error('[ExamGuard Security] Refusing to start in production with default development secrets.');
  }
}
