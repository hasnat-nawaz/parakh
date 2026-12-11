import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The website lives in web/. It builds into dist/ (Netlify publishes dist/).
// In local dev, /api calls go to scripts/local-server.ts on port 8888.
export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8888' },
  },
});
