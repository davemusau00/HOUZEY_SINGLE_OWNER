import { writeFileSync } from 'node:fs';
import pushTransport from '../dist/server/push-transport.cjs';

const [filename, ...extra] = process.argv.slice(2);
try {
  if (!filename || extra.length) throw new Error('Use node scripts/push-keygen.mjs <private-key-file>.');
  const keys = pushTransport.generateVAPIDKeys();
  writeFileSync(filename, JSON.stringify(keys) + '\n', { flag: 'wx', mode: 0o600 });
  console.log('Created the private HOUZEY push key file.');
} catch (error) {
  const message = error.code === 'EEXIST' ? 'The destination already exists. Keep the existing HOUZEY push keys.' :
    filename && !extra.length ? 'Could not create the HOUZEY push key file.' : error.message;
  console.error(message);
  process.exitCode = 1;
}
