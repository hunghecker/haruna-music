import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import dns from 'node:dns';
import { readFile } from 'node:fs/promises';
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

function vercelPublicAssets(): Plugin {
  return {
    name: 'haruna-vercel-public-assets',
    async generateBundle() {
      const assets = ['robots.txt', 'sitemap.xml', 'images/haruna-logo.png', 'images/haruna-bear-banner.png'];
      for (const fileName of assets) {
        const source = await readFile(new URL(`./public/${fileName}`, import.meta.url));
        this.emitFile({ type: 'asset', fileName, source });
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), localApi(), ...(mode === 'vercel' ? [vercelPublicAssets()] : [])],
  build: { outDir: 'dist', emptyOutDir: true, copyPublicDir: mode !== 'vercel' },
}));
