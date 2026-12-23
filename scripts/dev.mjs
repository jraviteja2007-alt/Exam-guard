import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const isWin = process.platform === 'win32';
const pythonVenv = isWin
  ? path.join(rootDir, 'services', 'ai-engine', '.venv', 'Scripts', 'python.exe')
  : path.join(rootDir, 'services', 'ai-engine', '.venv', 'bin', 'python');

const services = [
  {
    name: 'API',
    cmd: isWin ? 'pnpm.cmd' : 'pnpm',
    args: ['--filter', '@examguard/api', 'dev'],
    cwd: rootDir,
    useShell: isWin,
  },
  {
    name: 'WEB',
    cmd: isWin ? 'pnpm.cmd' : 'pnpm',
    args: ['--filter', '@examguard/web', 'dev'],
    cwd: rootDir,
    useShell: isWin,
  },
  {
    name: 'AI',
    cmd: fs.existsSync(pythonVenv) ? pythonVenv : 'python',
    args: ['-m', 'uvicorn', 'app.main:app', '--reload', '--host', '127.0.0.1', '--port', '8000'],
    cwd: path.join(rootDir, 'services', 'ai-engine'),
    useShell: false,
  },
];

const children = services.map((svc) => {
  const child = spawn(svc.cmd, svc.args, {
    cwd: svc.cwd,
    stdio: 'inherit',
    shell: svc.useShell,
  });
  child.on('error', (err) => {
    console.error(`[${svc.name}] failed to start:`, err.message);
  });
  return child;
});

function shutdown() {
  for (const child of children) {
    try {
      child.kill();
    } catch {
      // ignore already-exited child
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
