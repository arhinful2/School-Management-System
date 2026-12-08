import { spawn, type ChildProcess } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { app, BrowserWindow, dialog, ipcMain, safeStorage } from 'electron';
import { autoUpdater } from 'electron-updater';
import { startOfflineDesktopSyncWorker } from './syncWorker';

const DEFAULT_CLOUD_API_URL = process.env.SIRBUS_CLOUD_API_URL || 'https://api.sirbuscampus.com';
const LOCAL_SERVER_PORT = 39842;

interface CachedLicenseBundle {
  school_id: number;
  school_name: string;
  plan_key: string;
  token: string;
  public_key_pem: string;
  last_seen_utc?: string;
}

function getAppDataDir(): string {
  const dir = path.join(app.getPath('userData'), 'SirbusCampusData');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getOrCreateSealedMasterKey(dataDir: string): string {
  const keyFile = path.join(dataDir, 'db-master.key.bin');
  if (fs.existsSync(keyFile)) {
    const raw = fs.readFileSync(keyFile);
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(raw);
    }
    return raw.toString('utf8');
  }
  const secret = crypto.randomBytes(32).toString('hex');
  if (safeStorage.isEncryptionAvailable()) {
    fs.writeFileSync(keyFile, safeStorage.encryptString(secret));
  } else {
    fs.writeFileSync(keyFile, secret, { mode: 0o600 });
  }
  return secret;
}

function verifyCachedOfflineLicense(dataDir: string): {
  valid: boolean;
  mode: 'full' | 'grace' | 'read_only';
  reason: string;
  claims: Record<string, unknown> | null;
} {
  const licPath = path.join(dataDir, 'offline-license.lic.json');
  const clockPath = path.join(dataDir, 'monotonic-clock.json');
  if (!fs.existsSync(licPath)) {
    return { valid: true, mode: 'grace', reason: 'Starter offline trial active (connect online to bind school license).', claims: null };
  }

  let bundle: CachedLicenseBundle;
  try {
    bundle = JSON.parse(fs.readFileSync(licPath, 'utf8')) as CachedLicenseBundle;
  } catch {
    return { valid: false, mode: 'read_only', reason: 'Corrupt offline license file.', claims: null };
  }

  const parts = String(bundle.token || '').split('.');
  if (parts.length !== 3) {
    return { valid: false, mode: 'read_only', reason: 'Malformed license signature envelope.', claims: null };
  }

  const [h, p, s] = parts;
  const sigValid = crypto.verify(null, Buffer.from(`${h}.${p}`, 'utf8'), bundle.public_key_pem, Buffer.from(s, 'base64url'));
  if (!sigValid) {
    return { valid: false, mode: 'read_only', reason: 'Ed25519 signature check failed.', claims: null };
  }

  const claims = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')) as Record<string, any>;
  const nowMs = Date.now();

  // Clock rollback guard
  if (fs.existsSync(clockPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(clockPath, 'utf8')) as { last_seen_ms: number };
      if (prev.last_seen_ms && nowMs + 60_000 < prev.last_seen_ms) {
        return { valid: false, mode: 'read_only', reason: 'System clock rollback detected.', claims };
      }
    } catch {
      // ignore parse failure
    }
  }
  fs.writeFileSync(clockPath, JSON.stringify({ last_seen_ms: nowMs, updated_at: new Date().toISOString() }));

  const expMs = new Date(String(claims.expires_at)).getTime();
  const graceDays = Number(claims.offline_grace_days || 14);
  const graceEndMs = expMs + graceDays * 86400_000;

  if (nowMs <= expMs) return { valid: true, mode: 'full', reason: 'Valid offline desktop license.', claims };
  if (nowMs <= graceEndMs) {
    const daysLeft = Math.max(1, Math.ceil((graceEndMs - nowMs) / 86400_000));
    return { valid: true, mode: 'grace', reason: `Offline grace window active (${daysLeft} days left).`, claims };
  }
  return { valid: false, mode: 'read_only', reason: 'License & grace expired — Read-Only mode (export enabled).', claims };
}

async function waitForLocalServer(localUrl: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${localUrl}/api/licensing/plans`);
      if (res.ok) return;
    } catch {
      // still booting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
}

function startLocalBackendServer(envVars: Record<string, string>): ChildProcess {
  const packagedRoot = app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked') : path.resolve(__dirname, '..', '..');
  const serverEntry = path.join(packagedRoot, 'server.ts');
  const tsxBin = path.join(packagedRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx');
  const child = spawn(tsxBin, [serverEntry], {
    cwd: packagedRoot,
    env: { ...process.env, ...envVars },
    stdio: 'ignore',
    windowsHide: true,
  });
  return child;
}

async function createMainWindow(localUrl: string) {
  const win = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    title: 'Sirbus Campus OS — Desktop Edition',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Always opens directly to the School Login screen (or active session)
  await win.loadURL(localUrl);
}

let serverProcess: ChildProcess | null = null;
const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.whenReady().then(async () => {
    const dataDir = getAppDataDir();
    const dbPath = path.join(dataDir, 'school_management_offline.db');
    const masterKey = getOrCreateSealedMasterKey(dataDir);

    const serverEnv: Record<string, string> = {
      SQLITE_DB_PATH: dbPath,
      ENCRYPTION_MASTER_KEY: masterKey,
      NODE_ENV: 'production',
      PORT: String(LOCAL_SERVER_PORT),
    };
    Object.assign(process.env, serverEnv);

    serverProcess = startLocalBackendServer(serverEnv);
    const localUrl = `http://127.0.0.1:${LOCAL_SERVER_PORT}`;
    await waitForLocalServer(localUrl);

    const licenseState = verifyCachedOfflineLicense(dataDir);
    const syncHandle = startOfflineDesktopSyncWorker({
      localApiBase: localUrl,
      cloudApiBase: DEFAULT_CLOUD_API_URL,
      dataDir,
    });

    ipcMain.handle('desktop:get-license-state', () => verifyCachedOfflineLicense(dataDir));
    ipcMain.handle('desktop:import-license-file', async () => {
      const pick = await dialog.showOpenDialog({
        title: 'Select Offline License (.lic.json)',
        filters: [{ name: 'Sirbus License', extensions: ['json', 'lic'] }],
        properties: ['openFile'],
      });
      if (pick.canceled || !pick.filePaths[0]) return { imported: false };
      fs.copyFileSync(pick.filePaths[0], path.join(dataDir, 'offline-license.lic.json'));
      return { imported: true, state: verifyCachedOfflineLicense(dataDir) };
    });
    ipcMain.handle('desktop:set-cloud-session', (_evt, tokens: { cloud_token?: string; local_token?: string; device_id?: string }) => {
      syncHandle.setSessionTokens(tokens || {});
      return { saved: true };
    });
    ipcMain.handle('desktop:trigger-sync', () => syncHandle.runSyncCycle());
    ipcMain.handle('desktop:diagnostics', () => ({
      version: app.getVersion(),
      dataDir,
      dbPath,
      licenseState,
    }));

    // Check auto-updates silently when online
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});

    await createMainWindow(localUrl);
  });

  app.on('before-quit', () => {
    if (serverProcess && !serverProcess.killed) {
      serverProcess.kill();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
