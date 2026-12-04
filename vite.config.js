import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { apiMiddleware } from './server/api.js';

/** Serves the local market-data API (server/api.js) from the Vite dev and preview servers. */
const tradebookApi = () => ({
  name: 'tradebook-api',
  configureServer(server) {
    server.middlewares.use(apiMiddleware);
  },
  configurePreviewServer(server) {
    server.middlewares.use(apiMiddleware);
  },
});

export default defineConfig(({ mode }) => {
  // Make .env values (e.g. DATABENTO_API_KEY) available to the API only — never to the browser bundle.
  const env = loadEnv(mode, process.cwd(), '');
  for (const [k, v] of Object.entries(env)) if (!(k in process.env)) process.env[k] = v;

  return { plugins: [react(), tradebookApi()] };
});
