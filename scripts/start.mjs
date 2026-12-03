import { createServer } from 'node:http';
import { serveAssets } from '../dist/server/index.js';
import { localDatabase, nodeHandler, nodeOptions } from '../server/node.mjs';
import { phoneFetch } from '../server/auth/http.mjs';

const options = nodeOptions(8788);
const db = localDatabase(options);
const server = createServer(nodeHandler((request, context) => phoneFetch(request, db, serveAssets, context), options));
server.on('close', () => db.close());
server.listen(options.port, options.host, () => console.log('HOUZEY ERP at ' + (options.publicOrigin?.origin ?? 'http://' + options.host + ':' + options.port)));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());
