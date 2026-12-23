import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { CodingTestCase } from '@examguard/types';

export interface SandboxExecutionResult {
  language: 'javascript' | 'python';
  passedCount: number;
  totalCount: number;
  cases: Array<{
    id: string;
    passed: boolean;
    actualOutput: string;
    expectedOutput: string;
    isHidden: boolean;
    error?: string;
    durationMs: number;
  }>;
}

const PYTHON_SANDBOX_WRAPPER = `
import builtins, sys
for mod in ("subprocess", "socket", "http", "urllib", "ctypes", "shutil", "multiprocessing"):
    sys.modules[mod] = None
import os as _os
for attr in ("system", "popen", "spawnl", "spawnv", "execv", "execl", "fork", "kill", "remove", "unlink", "rmdir"):
    if hasattr(_os, attr):
        delattr(_os, attr)
with open(sys.argv[1], "r", encoding="utf-8") as _f:
    _code = _f.read()
exec(compile(_code, "solution.py", "exec"), {"__name__": "__main__"})
`;

/**
 * Isolated temporary subprocess runner for coding test cases.
 * - JavaScript runs with Node `--permission` (blocks filesystem read/write, child_process, worker_threads) and empty env.
 * - Python runs with `-I -S` via a module-blocking wrapper and empty env.
 */
export async function executeCodingSubmission(params: {
  language: 'javascript' | 'python';
  sourceCode: string;
  testCases: CodingTestCase[];
  timeLimitMs?: number;
}): Promise<SandboxExecutionResult> {
  const timeoutMs = Math.min(params.timeLimitMs ?? 2000, 5000);
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'examguard-sandbox-'));
  const results: SandboxExecutionResult['cases'] = [];

  try {
    const ext = params.language === 'javascript' ? 'cjs' : 'py';
    const scriptPath = path.join(workDir, `solution.${ext}`);
    await fs.writeFile(scriptPath, params.sourceCode, 'utf8');

    const wrapperPath = path.join(workDir, 'runner.py');
    if (params.language === 'python') {
      await fs.writeFile(wrapperPath, PYTHON_SANDBOX_WRAPPER, 'utf8');
    }

    const pythonBin =
      process.env.PYTHON_SANDBOX_BIN ||
      (process.platform === 'win32'
        ? 'C:\\Users\\Ravi Teja\\AppData\\Local\\Python\\bin\\python.exe'
        : 'python3');

    for (const tc of params.testCases) {
      const start = Date.now();
      const runResult = await runSingleProcess({
        cmd: params.language === 'javascript' ? process.execPath : pythonBin,
        args:
          params.language === 'javascript'
            ? ['--permission', '--max-old-space-size=64', scriptPath]
            : ['-I', '-S', wrapperPath, scriptPath],
        cwd: workDir,
        stdinData: tc.input,
        timeoutMs,
      });

      const durationMs = Date.now() - start;
      const normalizedActual = runResult.stdout.trim();
      const normalizedExpected = tc.expectedOutput.trim();
      const passed = !runResult.timedOut && runResult.exitCode === 0 && normalizedActual === normalizedExpected;

      results.push({
        id: tc.id,
        passed,
        actualOutput: tc.isHidden ? (passed ? '[Hidden Passed]' : '[Hidden Mismatch]') : normalizedActual,
        expectedOutput: tc.isHidden ? '[Hidden]' : normalizedExpected,
        isHidden: tc.isHidden,
        error: runResult.timedOut
          ? `Execution exceeded ${timeoutMs}ms time limit`
          : runResult.stderr.trim() || undefined,
        durationMs,
      });
    }
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }

  return {
    language: params.language,
    passedCount: results.filter((c) => c.passed).length,
    totalCount: results.length,
    cases: results,
  };
}

function runSingleProcess(opts: {
  cmd: string;
  args: string[];
  cwd: string;
  stdinData: string;
  timeoutMs: number;
}): Promise<{ stdout: string; stderr: string; exitCode: number | null; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(opts.cmd, opts.args, {
      cwd: opts.cwd,
      env: {},
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, opts.timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < 16384) stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 8192) stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ stdout, stderr: err.message, exitCode: 1, timedOut });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: code, timedOut });
    });

    child.stdin.write(opts.stdinData);
    child.stdin.end();
  });
}
