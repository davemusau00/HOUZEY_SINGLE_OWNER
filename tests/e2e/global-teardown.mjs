import { setTimeout as delay } from 'node:timers/promises';

export default async function globalTeardown() {
  const child = globalThis.houzeyE2ERehearsal;
  const pid = Number(process.env.HOUZEY_E2E_REHEARSAL_PID);
  if (child && child.exitCode === null) {
    const exited = new Promise(resolve => child.once('exit', resolve));
    child.kill('SIGTERM');
    await Promise.race([exited, delay(3000)]);
    if (child.exitCode === null) child.kill('SIGKILL');
  } else if (pid) {
    try { process.kill(pid, 'SIGTERM'); } catch { /* already stopped */ }
  }
  for (const key of ['HOUZEY_E2E_REHEARSAL_PID', 'HOUZEY_E2E_REHEARSAL_EXIT', 'HOUZEY_E2E_OWNER_PHONE',
    'HOUZEY_E2E_OWNER_PASSWORD', 'HOUZEY_E2E_MANAGER_PHONE', 'HOUZEY_E2E_MANAGER_PASSWORD',
    'HOUZEY_E2E_FINANCE_PHONE', 'HOUZEY_E2E_FINANCE_PASSWORD', 'HOUZEY_E2E_REVIEWER_PHONE',
    'HOUZEY_E2E_REVIEWER_PASSWORD', 'HOUZEY_E2E_TENANT_PHONE', 'HOUZEY_E2E_TENANT_PASSWORD',
    'HOUZEY_E2E_CARETAKER_PHONE', 'HOUZEY_E2E_CARETAKER_PASSWORD']) delete process.env[key];
}
