import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The website lives in web/. It builds into dist/ (Netlify publishes dist/).
//   web/index.html -> web/site/  : the public site and seller pages (/, /c/:id, /login, /shop, /scan)
//   web/admin.html -> web/src/   : the admin tools at /admin (photo upload, box editing, setup)
// In local dev, /api calls go to scripts/local-server.ts on port 8888.
const here = fileURLToPath(new URL('.', import.meta.url));

/** In dev and preview, /admin and /admin/... load admin.html (on Netlify, netlify.toml does this). */
function adminPages(): Plugin {
  const rewrite = (req: { url?: string; headers: { accept?: string } }, _res: unknown, next: () => void) => {
    if (req.url && /^\/admin(\/|\?|$)/.test(req.url) && req.headers.accept?.includes('text/html')) req.url = '/admin.html';
    next();
  };
  return {
    name: 'admin-pages',
    configureServer: (server) => void server.middlewares.use(rewrite),
    configurePreviewServer: (server) => void server.middlewares.use(rewrite),
  };
}

export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss(), adminPages()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: { input: { main: resolve(here, 'web/index.html'), admin: resolve(here, 'web/admin.html') } },
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8888' },
  },
});
