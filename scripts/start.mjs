import { createServer } from 'node:http';
import { serveAssets } from '../dist/server/index.js';
import pushTransport from '../dist/server/push-transport.cjs';
import { localDatabase, nodeHandler, nodeOptions } from '../server/node.mjs';
import { phoneFetch } from '../server/auth/http.mjs';
import { createPushSender, pushConfiguration, startPushDispatcher } from '../server/push/dispatch.mjs';

const options = nodeOptions(8788);
const db = localDatabase(options);
let vapid;
let stopPush;
try { vapid = pushConfiguration(options.publicOrigin); }
catch { console.warn('HOUZEY browser push is unavailable. Check the push key file and HTTPS origin.'); }
const push = vapid && { publicKey: vapid.publicKey };
const server = createServer(nodeHandler((request, context) => phoneFetch(request, db, serveAssets, { ...context, push }), options));
server.on('close', async () => {
  await stopPush?.();
  db.close();
});
server.listen(options.port, options.host, () => {
  if (vapid) stopPush = startPushDispatcher(db, createPushSender(vapid, pushTransport.generateRequestDetails));
  console.log('HOUZEY ERP at ' + (options.publicOrigin?.origin ?? 'http://' + options.host + ':' + options.port));
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());
