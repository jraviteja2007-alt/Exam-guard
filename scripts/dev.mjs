import { spawn } from 'node:child_process';
import path from 'node:path';

const rootDir = process.cwd();
const isWin = process.platform === 'win32';
const pnpmCmd = isWin ? 'pnpm.cmd' : 'pnpm';
const uvicornPath = isWin
  ? path.join(rootDir, 'services', 'ai-engine', '.venv', 'Scripts', 'uvicorn.exe')
  : path.join(rootDir, 'services', 'ai-engine', '.venv', 'bin', 'uvicorn');

const services = [
  { name: 'API', cmd: pnpmCmd, args: ['--filter', '@examguard/api', 'dev'], cwd: rootDir },
  { name: 'WEB', cmd: pnpmCmd, args: ['--filter', '@examguard/web', 'dev'], cwd: rootDir },
  {
    name: 'AI',
    cmd: uvicornPath,
    args: ['app.main:app', '--host', '127.0.0.1', '--port', '8000'],
    cwd: path.join(rootDir, 'services', 'ai-engine'),
  },
];

const children = services.map((svc) => {
  const child = spawn(svc.cmd, svc.args, {
    cwd: svc.cwd,
    stdio: 'inherit',
    shell: isWin && svc.cmd.endsWith('.cmd'),
  });
  child.on('error', (err) => {
    console.error(`[${svc.name}] failed to start:`, err.message);
  });
  return child;
});

function shutdown() {
  for (const child of children) {
    child.kill();
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
