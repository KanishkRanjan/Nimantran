import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const LOCAL_SITE = 'http://localhost:4331';
const SITE_FILES = ['/base.css', '/app.css', '/fonts', '/icon.svg'];
const fromSite = Object.fromEntries([
  ...['/api', ...SITE_FILES].map(path => [path, LOCAL_SITE]),
  ...SITE_FILES.map(path => [`/room${path}`, { target: LOCAL_SITE, rewrite: p => p.replace(/^\/room/, '') }]),
]);

export default defineConfig({
  base: '/room/',
  plugins: [react()],
  server: { proxy: { ...fromSite, '/live': { target: LOCAL_SITE.replace('http', 'ws'), ws: true } }, fs: { allow: ['..'] } },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1200 },
  test: { environment: 'jsdom', include: ['test/**/*.test.{js,jsx}'] },
});
