import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, safeStorage, screen } from 'electron';
import { EncryptedSqliteStore } from './offlineStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let mainWindow: BrowserWindow | null = null;
let store: EncryptedSqliteStore;
let emergencyExitFailures = 0;
let emergencyExitLockUntil = 0;

async function loadOrCreateVaultKey(userDataDir: string): Promise<Buffer> {
  if (process.env.ENCRYPTION_KEY_HEX && /^[0-9a-fA-F]{64}$/.test(process.env.ENCRYPTION_KEY_HEX)) {
    return Buffer.from(process.env.ENCRYPTION_KEY_HEX, 'hex');
  }

  const keyFile = path.join(userDataDir, 'vault.key');
  try {
    const raw = await fs.readFile(keyFile);
    if (safeStorage.isEncryptionAvailable()) {
      const hex = safeStorage.decryptString(raw);
      return Buffer.from(hex, 'hex');
    }
    return Buffer.from(raw.toString('utf8').trim(), 'hex');
  } catch {
    const randomKey = crypto.randomBytes(32);
    await fs.mkdir(userDataDir, { recursive: true });
    if (safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(randomKey.toString('hex'));
      await fs.writeFile(keyFile, encrypted, { mode: 0o600 });
    } else {
      await fs.writeFile(keyFile, randomKey.toString('hex'), { mode: 0o600 });
    }
    return randomKey;
  }
}

function verifyPackageIntegrity(payload: unknown, signature: string): boolean {
  const secret = process.env.PACKAGE_SIGNING_SECRET;
  if (!secret || secret.length < 16) {
    return false;
  }
  const expected = crypto.createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
}

function assertTrustedIpcSender(event: Electron.IpcMainInvokeEvent): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    throw new Error('UNAUTHORIZED_IPC: main window unavailable');
  }
  if (event.sender.id !== mainWindow.webContents.id) {
    throw new Error('UNAUTHORIZED_IPC: untrusted webContents sender');
  }
  const frameUrl = event.senderFrame?.url ?? '';
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const isLocalFile = frameUrl.startsWith('file://');
  const isDevOrigin = Boolean(devUrl && frameUrl.startsWith(devUrl));
  if (!isLocalFile && !isDevOrigin) {
    throw new Error('UNAUTHORIZED_IPC: untrusted sender origin');
  }
}

async function createWindow() {
  const userDataDir = app.getPath('userData');
  const vaultKey = await loadOrCreateVaultKey(userDataDir);
  store = new EncryptedSqliteStore(userDataDir, vaultKey);
  await store.init();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (e, url) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    const allowed = url.startsWith('file://') || Boolean(devUrl && url.startsWith(devUrl));
    if (!allowed) {
      e.preventDefault();
    }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    await mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    await mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  void createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// --- Validated IPC Handlers (Section 76 / EG-008) ---
ipcMain.handle('device:info', (event) => {
  assertTrustedIpcSender(event);
  return {
    deviceId: `DESK-${os.hostname().toUpperCase()}`,
    hostname: os.hostname(),
    platform: process.platform,
    appVersion: app.getVersion(),
    displayCount: screen.getAllDisplays().length,
  };
});

ipcMain.handle('kiosk:set', (event, enabled: unknown) => {
  assertTrustedIpcSender(event);
  if (typeof enabled !== 'boolean' || !mainWindow) return false;
  mainWindow.setFullScreen(enabled);
  mainWindow.setAlwaysOnTop(enabled, 'screen-saver');
  return mainWindow.isFullScreen();
});

ipcMain.handle('kiosk:emergencyExit', (event, recoveryCode: unknown) => {
  assertTrustedIpcSender(event);
  if (Date.now() < emergencyExitLockUntil) {
    return { unlocked: false, rateLimited: true };
  }
  const expectedHash = process.env.DESKTOP_EMERGENCY_CODE_HASH;
  if (typeof recoveryCode !== 'string' || !expectedHash || !mainWindow) {
    return { unlocked: false };
  }
  const actualHash = crypto.createHash('sha256').update(recoveryCode).digest('hex');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(actualHash, 'hex'), Buffer.from(expectedHash, 'hex'))) {
      emergencyExitFailures += 1;
      if (emergencyExitFailures >= 5) {
        emergencyExitLockUntil = Date.now() + 60_000;
        emergencyExitFailures = 0;
      }
      return { unlocked: false };
    }
  } catch {
    return { unlocked: false };
  }
  emergencyExitFailures = 0;
  mainWindow.setAlwaysOnTop(false);
  mainWindow.setFullScreen(false);
  return { unlocked: true };
});

ipcMain.handle('offline:savePackage', async (event, args: { examId: string; payload: unknown; signature: string }) => {
  assertTrustedIpcSender(event);
  if (!args?.examId || !args?.payload || !args?.signature) {
    throw new Error('Malformed offline package payload');
  }
  const verified = verifyPackageIntegrity(args.payload, args.signature);
  if (!verified) {
    throw new Error('Offline package signature verification failed or PACKAGE_SIGNING_SECRET is unconfigured.');
  }
  await store.savePackage(args.examId, JSON.stringify(args.payload), args.signature);
  return { saved: true, verified: true };
});

ipcMain.handle('offline:listPackages', (event) => {
  assertTrustedIpcSender(event);
  return store.listPackages();
});
ipcMain.handle('offline:getAnswers', (event, examId: string) => {
  assertTrustedIpcSender(event);
  return store.getSavedAnswers(examId);
});

ipcMain.handle('offline:saveAnswer', async (event, args: { examId: string; questionId: string; answer: unknown }) => {
  assertTrustedIpcSender(event);
  if (!args?.examId || !args?.questionId) throw new Error('Invalid answer arguments');
  await store.saveAnswer(args.examId, args.questionId, JSON.stringify(args.answer));
  return { saved: true };
});

ipcMain.handle('offline:recordEvent', async (event, args: { eventId: string; examId: string; event: unknown }) => {
  assertTrustedIpcSender(event);
  if (!args?.eventId || !args?.examId) throw new Error('Invalid event arguments');
  await store.recordEvent(args.eventId, args.examId, JSON.stringify(args.event));
  return { recorded: true };
});

ipcMain.handle('offline:getPendingSync', (event, examId: string) => {
  assertTrustedIpcSender(event);
  return store.getPendingSyncData(examId);
});
ipcMain.handle('offline:markSubmitted', async (event, examId: string) => {
  assertTrustedIpcSender(event);
  await store.markSubmitted(examId);
  return { submitted: true };
});
ipcMain.handle('offline:markSynced', async (event, examId: string) => {
  assertTrustedIpcSender(event);
  await store.markSynced(examId);
  return { synced: true };
});
