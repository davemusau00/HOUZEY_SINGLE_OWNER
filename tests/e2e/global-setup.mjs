import { spawn } from 'node:child_process';
import { once } from 'node:events';

const port = 18890;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export default async function globalSetup() {
  const child = spawn(process.execPath, ['scripts/rehearse.mjs', '--phone'], {
    cwd: process.cwd(),
    windowsHide: true,
    env: { ...process.env, HOUZEY_REHEARSAL_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  globalThis.houzeyE2ERehearsal = child;
  process.env.HOUZEY_E2E_REHEARSAL_PID = String(child.pid);

  const credentials = new Map();
  const safeLines = [];
  let pending = '';
  let listening = false;
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-4000); });

  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The isolated HOUZEY phone rehearsal did not start in 90 seconds.')), 90_000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => {
      if (!listening || !credentials.has('0700000001')) {
        clearTimeout(timer);
        reject(new Error('The isolated HOUZEY phone rehearsal exited before test setup. ' + safeLines.join('\n') + '\n' + stderr));
      }
      if (code && code !== 0) process.env.HOUZEY_E2E_REHEARSAL_EXIT = String(code);
    });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      pending += chunk;
      const lines = pending.split(/\r?\n/);
      pending = lines.pop() ?? '';
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const login = line.match(/\b(07\d{8})\s+(\S+)\s{2,}/);
        if (login) {
          credentials.set(login[1], login[2]);
          continue;
        }
        safeLines.push(line);
        if (line.includes('HOUZEY phone sign-in rehearsal at http://127.0.0.1:' + port + '/')) listening = true;
        if (listening && credentials.has('0700000001') && credentials.has('0700000002') && credentials.has('0700000009')) {
          clearTimeout(timer);
          resolve();
        }
      }
    });
  });

  try {
    await ready;
    if (!credentials.has('0700000003') || !credentials.has('0700000006') || !credentials.has('0700000009'))
      throw new Error('An isolated finance, tenant or caretaker rehearsal account is missing.');
    process.env.HOUZEY_E2E_OWNER_PHONE = '0700000001';
    process.env.HOUZEY_E2E_OWNER_PASSWORD = credentials.get('0700000001');
    process.env.HOUZEY_E2E_MANAGER_PHONE = '0700000002';
    process.env.HOUZEY_E2E_MANAGER_PASSWORD = credentials.get('0700000002');
    process.env.HOUZEY_E2E_FINANCE_PHONE = '0700000003';
    process.env.HOUZEY_E2E_FINANCE_PASSWORD = credentials.get('0700000003');
    process.env.HOUZEY_E2E_REVIEWER_PHONE = '0700000004';
    process.env.HOUZEY_E2E_REVIEWER_PASSWORD = credentials.get('0700000004');
    process.env.HOUZEY_E2E_TENANT_PHONE = '0700000006';
    process.env.HOUZEY_E2E_TENANT_PASSWORD = credentials.get('0700000006');
    process.env.HOUZEY_E2E_CARETAKER_PHONE = '0700000009';
    process.env.HOUZEY_E2E_CARETAKER_PASSWORD = credentials.get('0700000009');
    await wait(100);
  } catch (error) {
    child.kill('SIGTERM');
    throw error;
  }
}
