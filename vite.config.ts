import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import dns from 'node:dns';
import { handleMusicApi } from './server/music-api';

dns.setDefaultResultOrder('ipv4first');

function localApi(): Plugin {
  return {
    name: 'haruna-local-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        void handleMusicApi(req, res, undefined, true).catch(next);
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), localApi()],
  publicDir: mode === 'vercel' ? false : 'public',
  build: { outDir: 'dist', emptyOutDir: true },
}));
