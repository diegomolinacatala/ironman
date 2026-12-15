/**
 * Starts `wrangler dev` in cloudflare/ai with a random one-off secret and stops only that process.
 * The model is always remote (Workers AI); this machine must already be logged in to Cloudflare.
 * The secret is passed on the command line, never written to a file, and masked from any output.
 */
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export interface RunningWorker {
  url: string;
  secret: string;
  stop: () => Promise<void>;
}

const READY_TIMEOUT_MS = 120_000;
const WORKER_DIR = fileURLToPath(new URL('../../cloudflare/ai', import.meta.url));

function killTree(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.pid === undefined) return resolve();
    child.once('exit', () => resolve());
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
    setTimeout(resolve, 5_000);
  });
}

export async function startWorker(): Promise<RunningWorker> {
  const secret = randomBytes(32).toString('hex');
  const mask = (text: string): string => text.split(secret).join('[secret]');
  const child = spawn('npx', ['--yes', 'wrangler', 'dev', '--ip', '127.0.0.1', '--var', `AI_SHARED_SECRET:${secret}`], {
    cwd: WORKER_DIR,
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
  });
  let log = '';
  const url = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`wrangler dev not ready after ${READY_TIMEOUT_MS / 1000}s`)), READY_TIMEOUT_MS);
    const onData = (chunk: Buffer): void => {
      log = (log + chunk.toString()).slice(-4000);
      const ready = /Ready on (http:\/\/[^\s]+)/.exec(log);
      if (ready) {
        clearTimeout(timer);
        resolve(ready[1]);
      }
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`wrangler dev exited (${code}) before it was ready`));
    });
  }).catch(async (error: unknown) => {
    await killTree(child);
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`${reason}\n--- last output ---\n${mask(log)}`);
  });
  return { url, secret, stop: () => killTree(child) };
}
