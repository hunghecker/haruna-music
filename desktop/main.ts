import { app, BrowserWindow, dialog, session, shell } from 'electron';
import { randomBytes } from 'node:crypto';
import dns from 'node:dns';
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { handleMusicApi } from '../server/music-api';
import { resolveYtdl } from './ytdl';
import { installDynamicIsland } from './dynamic-island';
import { createLyricsSync } from './lyrics-sync';

// Keep a stable origin so IndexedDB and local storage survive application updates.
const address = '127.0.0.1';
const port = 47639;
const origin = `http://${address}:${port}`;
const token = randomBytes(32).toString('hex');
const webDir = join(app.getAppPath(), 'dist');
const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};
const contentPolicy = [
  "default-src 'none'",
  "script-src 'self' https://www.youtube.com https://s.ytimg.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' https: data: blob:",
  "media-src 'self' blob: https://*.sndcdn.com https://*.soundcloud.cloud",
  "connect-src 'self' https://api.github.com https://www.youtube.com https://*.sndcdn.com https://*.soundcloud.cloud",
  'frame-src https://www.youtube.com',
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

dns.setDefaultResultOrder('ipv4first');

let refreshIslandLyrics = () => {};
const syncLyrics = createLyricsSync(app.getPath('appData'), () => refreshIslandLyrics());

const server = createServer((req, res) => {
  if (req.headers.host !== `${address}:${port}` || req.headers['x-haruna-desktop'] !== token) {
    res.writeHead(403).end();
    return;
  }

  const pathname = new URL(req.url || '/', origin).pathname;
  if (pathname === '/desktop/lyrics') {
    void syncLyrics(req, res);
    return;
  }
  if (pathname.startsWith('/api/')) {
    // Never allow renderer-controlled upstream server addresses in the desktop app.
    void handleMusicApi(req, res, undefined, false, resolveYtdl).catch(() => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    return;
  }

  const fileName = pathname === '/' ? 'index.html' : pathname.slice(1);
  const type = contentTypes[extname(fileName)];
  if (!type || !/^(?:index\.html|(?:assets|images)\/[\w.-]+)$/.test(fileName)) {
    res.writeHead(404).end();
    return;
  }

  const file = createReadStream(join(webDir, fileName));
  file.once('open', () => {
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Security-Policy': contentPolicy,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
    file.pipe(res);
  });
  file.on('error', () => {
    if (!res.headersSent) res.writeHead(404);
    res.end();
  });
  res.once('close', () => file.destroy());
});

function openExternal(url: string) {
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url).catch(console.error);
}

function openWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 390,
    minHeight: 540,
    backgroundColor: '#111116',
    autoHideMenuBar: false,
    icon: join(webDir, 'images', 'haruna-logo.png'),
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      enableWebSQL: false,
    },
  });
  window.webContents.setBackgroundThrottling(true);
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(`${origin}/`)) return;
    event.preventDefault();
    openExternal(url);
  });
  void window.loadURL(origin).catch((error) => {
    dialog.showErrorBox('Haruna Music', `Không thể mở ứng dụng.\n${error.message}`);
    app.quit();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  if (process.platform === 'win32') {
    // Read before Chromium initializes. Users can opt into GPU compositing from the Haruna menu.
    if (!existsSync(join(app.getPath('userData'), 'use-gpu'))) app.disableHardwareAcceleration();
    // Keep Chromium/V8 memory footprint lean on Windows without affecting audio playback.
    app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256 --optimize-for-size');
    app.commandLine.appendSwitch('disk-cache-size', String(32 * 1024 * 1024));
    app.commandLine.appendSwitch('media-cache-size', String(24 * 1024 * 1024));
    app.commandLine.appendSwitch('renderer-process-limit', '2');
    app.commandLine.appendSwitch(
      'disable-features',
      'SpellCheck,AutofillServerCommunication,Translate,OptimizationHints,MediaRouter,BackForwardCache,SpareRendererForSitePerProcess',
    );
  }
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => server.close());
  void app.whenReady().then(() => {
    app.setAppUserModelId('vn.id.qhung.harunamusic');
    session.defaultSession.setPermissionCheckHandler(() => false);
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [`${origin}/*`] }, (details, callback) => {
      if (details.resourceType !== 'mainFrame' && details.frame?.url?.startsWith(`${origin}/`) !== true) {
        callback({ requestHeaders: details.requestHeaders });
        return;
      }
      callback({ requestHeaders: { ...details.requestHeaders, 'x-haruna-desktop': token } });
    });
    server.once('error', (error) => {
      dialog.showErrorBox('Haruna Music', `Không thể khởi động dịch vụ nhạc trên máy.\n${error.message}`);
      app.quit();
    });
    server.listen(port, address, () => {
      openWindow();
      refreshIslandLyrics = installDynamicIsland() ?? (() => {});
    });
  });
}
