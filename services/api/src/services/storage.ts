import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';

const KEY = Buffer.from(env.ENCRYPTION_KEY_HEX, 'hex');

function getBaseStorageDir(): string {
  return path.resolve(process.cwd(), env.LOCAL_STORAGE_PATH);
}

/**
 * Encrypts binary evidence using AES-256-GCM before persisting to disk.
 * In production S3/MinIO mode, SSE-KMS or client-side envelope encryption is used.
 */
export async function saveEncryptedEvidence(params: {
  organizationId: string;
  evidenceId: string;
  buffer: Buffer;
}): Promise<{ storageKey: string; sha256: string; sizeBytes: number }> {
  const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const encrypted = Buffer.concat([cipher.update(params.buffer), cipher.final()]);
  const tag = cipher.getAuthTag();

  // Format: [12-byte IV][16-byte AuthTag][Ciphertext]
  const payload = Buffer.concat([iv, tag, encrypted]);
  const storageKey = `${params.organizationId}/${params.evidenceId}.enc`;
  const targetPath = path.join(getBaseStorageDir(), storageKey);

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, payload);

  return {
    storageKey,
    sha256,
    sizeBytes: params.buffer.byteLength,
  };
}

export async function readEncryptedEvidence(storageKey: string): Promise<Buffer> {
  const safeBase = getBaseStorageDir();
  const targetPath = path.resolve(safeBase, storageKey);
  if (!targetPath.startsWith(safeBase)) {
    throw new Error('Invalid storage path traversal attempt');
  }

  const raw = await fs.readFile(targetPath);
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);

  const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export async function deleteEvidenceObject(storageKey: string): Promise<void> {
  const safeBase = getBaseStorageDir();
  const targetPath = path.resolve(safeBase, storageKey);
  if (!targetPath.startsWith(safeBase)) return;
  await fs.rm(targetPath, { force: true });
}

export function createSignedEvidenceToken(evidenceId: string, organizationId: string, ttlSeconds = 300): string {
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${evidenceId}:${organizationId}:${expiresAt}`;
  const sig = crypto
    .createHmac('sha256', env.EVIDENCE_SIGNING_SECRET)
    .update(payload)
    .digest('hex');
  return Buffer.from(`${payload}:${sig}`).toString('base64url');
}

export function verifySignedEvidenceToken(
  token: string,
  expectedEvidenceId: string,
): { valid: boolean; organizationId?: string } {
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const [evidenceId, organizationId, expStr, sig] = decoded.split(':');
    if (!evidenceId || !organizationId || !expStr || !sig) return { valid: false };
    if (evidenceId !== expectedEvidenceId) return { valid: false };
    if (Number(expStr) < Math.floor(Date.now() / 1000)) return { valid: false };

    const expectedSig = crypto
      .createHmac('sha256', env.EVIDENCE_SIGNING_SECRET)
      .update(`${evidenceId}:${organizationId}:${expStr}`)
      .digest('hex');

    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
      return { valid: false };
    }
    return { valid: true, organizationId };
  } catch {
    return { valid: false };
  }
}

export function signOfflinePackage(payload: unknown): string {
  const canonical = JSON.stringify(payload);
  return crypto
    .createHmac('sha256', env.PACKAGE_SIGNING_SECRET)
    .update(canonical)
    .digest('hex');
}
