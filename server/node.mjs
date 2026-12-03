import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';
import { openLocalDatabase } from './db/sqlite.mjs';

export function nodeOptions(defaultPort, managedPreview = false) {
  const port = Number(process.env.HOUZEY_LOCAL_PORT ?? process.env.PORT ?? defaultPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Choose a valid HOUZEY_LOCAL_PORT.');
  const configured = process.env.HOUZEY_PUBLIC_ORIGIN;
  const publicOrigin = configured ? new URL(configured) : null;
  if (publicOrigin && (publicOrigin.protocol !== 'https:' || publicOrigin.pathname !== '/' || publicOrigin.search || publicOrigin.hash ||
      publicOrigin.username || publicOrigin.password || managedPreview)) throw new Error('Set HOUZEY_PUBLIC_ORIGIN to the HTTPS origin of the reverse proxy.');
  return { port, host: managedPreview ? '0.0.0.0' : '127.0.0.1', managedPreview, publicOrigin };
}

export function localDatabase({ managedPreview }) {
  const filename = managedPreview ? ':memory:' : process.env.HOUZEY_LOCAL_DB ?? '.houzey-local/pilot.sqlite';
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  return openLocalDatabase(filename);
}

export function nodeHandler(fetchApp, { port, managedPreview, publicOrigin, account }) {
  const origin = publicOrigin?.origin ?? 'http://127.0.0.1:' + port;
  const expectedHost = new URL(origin).host;
  return async (incoming, outgoing) => {
    try {
      if (!incoming.url?.startsWith('/') || incoming.url.startsWith('//')) { outgoing.writeHead(400).end(); return; }
      if (!managedPreview && incoming.headers.host !== expectedHost) { outgoing.writeHead(403).end(); return; }
      const headers = new Headers(incoming.headers);
      const requestOrigin = managedPreview && headers.get('sec-fetch-site') === 'same-origin' && headers.has('origin')
        ? new URL(headers.get('origin')).origin : origin;
      headers.delete('oai-authenticated-user-id');
      headers.delete('oai-authenticated-user-full-name');
      headers.delete('oai-authenticated-user-full-name-encoding');
      if (account) {
        headers.set('oai-authenticated-user-id', account.id);
        headers.set('oai-authenticated-user-full-name', account.name);
      }
      const method = incoming.method;
      const request = new Request(requestOrigin + incoming.url, {
        method, headers,
        ...(method === 'GET' || method === 'HEAD' ? {} : { body: Readable.toWeb(incoming), duplex: 'half' }),
      });
      const address = headers.get('x-real-ip') ?? '';
      const ip = publicOrigin && isIP(address) ? address : incoming.socket.remoteAddress;
      const response = await fetchApp(request, { ip });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
      else outgoing.end();
    } catch (error) {
      console.error('HOUZEY local request failed', error.name);
      if (!outgoing.headersSent) outgoing.writeHead(500);
      outgoing.end('Local request failed.');
    }
  };
}
