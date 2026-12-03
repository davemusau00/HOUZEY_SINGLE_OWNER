import { defineConfig } from 'vite';
import { localDatabase, nodeHandler, nodeOptions } from './server/node.mjs';
import { isApplicationRoute } from './server/runtime.mjs';
import { phoneFetch } from './server/auth/http.mjs';

export default defineConfig(({ command }) => {
  const config = { esbuild: { jsx: 'automatic' }, build: { target: 'es2020' } };
  if (command === 'build') return config;
  const options = nodeOptions(5173, process.env.SITES_MANAGED_LINUX_CONTAINER === '1');
  return {
    ...config,
    server: { host: options.host, port: options.port, strictPort: true },
    plugins: [{
      name: 'houzey-development-runtime',
      configureServer(server) {
        const db = localDatabase(options);
        server.httpServer.once('close', () => db.close());
        const handle = nodeHandler((request, context) => phoneFetch(request, db, null, context), options);
        server.middlewares.use((request, response, next) => {
          const path = request.url?.split('?', 1)[0];
          if (path && isApplicationRoute(path)) return handle(request, response);
          next();
        });
      },
    }],
  };
});
