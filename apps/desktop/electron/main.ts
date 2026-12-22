import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, screen } from 'electron';
import { EncryptedSqliteStore } from './offlineStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let mainWindow: BrowserWindow | null = null;
let store: EncryptedSqliteStore;

function verifyPackageIntegrity(payload: unknown, signature: string): boolean {
  const secret = process.env.PACKAGE_SIGNING_SECRET || 'examguard-dev-package-hmac-secret-key';
  const expected = crypto.createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
}

async function createWindow() {
  store = new EncryptedSqliteStore(app.getPath('userData'), process.env.ENCRYPTION_KEY_HEX);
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

// --- Validated IPC Handlers (Section 76) ---
ipcMain.handle('device:info', () => ({
  deviceId: `DESK-${os.hostname().toUpperCase()}`,
  hostname: os.hostname(),
  platform: process.platform,
  appVersion: app.getVersion(),
  displayCount: screen.getAllDisplays().length,
}));

ipcMain.handle('kiosk:set', (_e, enabled: unknown) => {
  if (typeof enabled !== 'boolean' || !mainWindow) return false;
  mainWindow.setFullScreen(enabled);
  mainWindow.setAlwaysOnTop(enabled, 'screen-saver');
  return mainWindow.isFullScreen();
});

ipcMain.handle('kiosk:emergencyExit', (_e, recoveryCode: unknown) => {
  const expected = process.env.DESKTOP_EMERGENCY_CODE || 'TECH-RECOVER-2026';
  if (recoveryCode !== expected || !mainWindow) {
    return { unlocked: false };
  }
  mainWindow.setAlwaysOnTop(false);
  mainWindow.setFullScreen(false);
  return { unlocked: true };
});

ipcMain.handle('offline:savePackage', async (_e, args: { examId: string; payload: unknown; signature: string }) => {
  if (!args?.examId || !args?.payload || !args?.signature) {
    throw new Error('Malformed offline package payload');
  }
  const verified = verifyPackageIntegrity(args.payload, args.signature);
  if (!verified) {
    throw new Error('Offline package signature verification failed (tampered or mismatched secret).');
  }
  await store.savePackage(args.examId, JSON.stringify(args.payload), args.signature);
  return { saved: true, verified: true };
});

ipcMain.handle('offline:listPackages', () => store.listPackages());

ipcMain.handle('offline:saveAnswer', async (_e, args: { examId: string; questionId: string; answer: unknown }) => {
  if (!args?.examId || !args?.questionId) throw new Error('Invalid answer arguments');
  await store.saveAnswer(args.examId, args.questionId, JSON.stringify(args.answer));
  return { saved: true };
});

ipcMain.handle('offline:recordEvent', async (_e, args: { eventId: string; examId: string; event: unknown }) => {
  if (!args?.eventId || !args?.examId) throw new Error('Invalid event arguments');
  await store.recordEvent(args.eventId, args.examId, JSON.stringify(args.event));
  return { recorded: true };
});

ipcMain.handle('offline:getPendingSync', (_e, examId: string) => store.getPendingSyncData(examId));
ipcMain.handle('offline:markSubmitted', async (_e, examId: string) => {
  await store.markSubmitted(examId);
  return { submitted: true };
});
ipcMain.handle('offline:markSynced', async (_e, examId: string) => {
  await store.markSynced(examId);
  return { synced: true };
});
