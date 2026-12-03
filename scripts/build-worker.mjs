import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { build } from 'esbuild';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8',
};
const serviceWorker = await readFile('public/sw.js', 'utf8');
const version = createHash('sha256').update(serviceWorker).update(await readFile('dist/offline.html'))
  .update(await readFile('dist/index.html')).update(await readFile('dist/assets/houzey-192.png')).digest('hex').slice(0, 16);
await writeFile('dist/sw.js', serviceWorker.replace('__HOUZEY_RELEASE__', version));
const files = await readdir('dist', { recursive: true, withFileTypes: true });
const assets = {};
for (const file of files) {
  const filename = join(file.parentPath, file.name);
  const resource = '/' + relative('dist', filename).split(sep).join('/');
  if (!file.isFile() || !types[extname(file.name)] || resource.startsWith('/server/')) continue;
  assets[resource] = [types[extname(file.name)], (await readFile(filename)).toString('base64')];
}
if (!Object.hasOwn(assets, '/index.html')) throw new Error('Build the frontend before packaging the Worker.');

await mkdir('dist/server', { recursive: true });
await build({
  entryPoints: ['server/worker.mjs'], outfile: 'dist/server/index.js', format: 'esm', bundle: true, minify: true,
  plugins: [{
    name: 'compiled-vite-assets',
    setup(builder) {
      builder.onResolve({ filter: /^houzey-site-assets$/ }, () => ({ path: 'assets', namespace: 'houzey' }));
      builder.onLoad({ filter: /^assets$/, namespace: 'houzey' }, () => ({ contents: 'export default ' + JSON.stringify(assets) }));
    },
  }],
});

await build({
  stdin: {
    contents: "export { generateRequestDetails, generateVAPIDKeys } from 'web-push';",
    resolveDir: process.cwd(),
  },
  outfile: 'dist/server/push-transport.cjs',
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  bundle: true,
});
