import { islandPerformance } from './island-performance';
import { app, dialog, Menu, shell } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function installDynamicIsland() {
  if (process.platform !== 'win32') return;
  const preferences = join(app.getPath('userData'), 'dynamic-island.json');
  const directory = app.isPackaged
    ? join(process.resourcesPath, 'dynamic-rust')
    : join(app.getAppPath(), 'desktop', 'vendor', 'dynamic-rust');
  let enabled = true;
  let child: ChildProcess | null = null;
  let lyricsPresetVersion = 0;
  let applyingLyrics = false;
  let stopping: Promise<void> = Promise.resolve();
  let quitting = false;
  let lyricsRefreshTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    const saved = JSON.parse(readFileSync(preferences, 'utf8'));
    enabled = saved.enabled !== false;
    lyricsPresetVersion = saved.lyricsPresetVersion ?? 0;
  } catch {}

  function savePreferences() {
    const temporary = preferences + '.tmp';
    writeFileSync(temporary, JSON.stringify({ enabled, lyricsPresetVersion }), 'utf8');
    renameSync(temporary, preferences);
  }

  function applyLyricsPreset() {
    const folder = join(app.getPath('appData'), 'DynamicRust');
    const path = join(folder, 'config.json');
    let config: Record<string, unknown> = {};
    if (existsSync(path)) {
      const original = readFileSync(path, 'utf8');
      config = JSON.parse(original);
      if (!config || typeof config !== 'object' || Array.isArray(config)) {
        throw new Error('Invalid DynamicRust settings');
      }
      const backup = join(folder, 'config.before-haruna-lyrics.json');
      if (!existsSync(backup)) writeFileSync(backup, original, 'utf8');
    }
    mkdirSync(folder, { recursive: true });
    const temporary = path + '.haruna.tmp';
    writeFileSync(temporary, JSON.stringify({
      ...config,
      showLyrics: true,
      lyricsTransition: 'karaoke',
      lyricsIdleLines: 1,
      lyricsDynamicWidth: false,
      lyricsAlign: 'center',
      lyricsShowIcon: true,
      lyricsTransitionSpeed: 1,
      glassPreset: 'liquid',
      glassOpacity: 0.46,
      specularIntensity: 0.86,
      shadowIntensity: 0.45,
      ambientGlow: true,
      ...islandPerformance(config),
    }, null, 2), 'utf8');
    renameSync(temporary, path);
    lyricsPresetVersion = 3;
    savePreferences();
  }

  function stop() {
    const running = child;
    child = null;
    if (!running || running.exitCode !== null) return stopping;
    stopping = new Promise<void>(resolve => {
      running.once('exit', () => resolve());
      if (!running.kill()) resolve();
    });
    return stopping;
  }

  async function enableLyrics() {
    if (applyingLyrics) return;
    applyingLyrics = true;
    try {
      await stop();
      applyLyricsPreset();
      enabled = true;
      savePreferences();
      menu.getMenuItemById('dynamic-island')!.checked = true;
      await start();
    } catch {
      dialog.showErrorBox('Lời bài hát', 'Không cập nhật được cấu hình DynamicRust. Hãy kiểm tra quyền ghi vào thư mục DynamicRust trong AppData.');
    } finally {
      applyingLyrics = false;
    }
  }

  async function start() {
    await stopping;
    if (quitting || child) return;
    const executable = join(directory, 'DynamicRust.exe');
    if (!existsSync(executable)) {
      dialog.showErrorBox('Dynamic Island', 'Thiếu DynamicRust.exe. Hãy chạy npm run desktop:prepare-island hoặc cài lại bản Haruna có Dynamic Island.');
      return;
    }
    const launched = spawn(executable, [], { cwd: directory, windowsHide: true });
    child = launched;
    launched.once('error', () => {
      if (child === launched) child = null;
      dialog.showErrorBox('Dynamic Island', 'Không mở được DynamicRust. Hãy kiểm tra tệp DynamicRust.exe trong thư mục ứng dụng.');
    });
    // DynamicRust's own single-instance mutex handles an already-running Island.
    launched.once('exit', () => {
      if (child === launched) child = null;
    });
  }

  const gpuFlag = join(app.getPath('userData'), 'use-gpu');
  const menu = Menu.buildFromTemplate([
    {
      label: 'Haruna',
      submenu: [
        {
          id: 'dynamic-island',
          label: 'Mở Island cùng Haruna',
          type: 'checkbox',
          checked: enabled,
          accelerator: 'Control+Shift+D',
          click: async item => {
            enabled = item.checked;
            try {
              savePreferences();
            } catch {
              dialog.showErrorBox('Dynamic Island', 'Không lưu được cài đặt Dynamic Island.');
            }
            if (enabled) start();
            else await stop();
          },
        },
        { label: 'Hiện Dynamic Island', click: start },
        { label: 'Áp dụng lời karaoke Liquid Glass', click: enableLyrics },
        {
          label: 'DynamicRust — AndrewQng',
          click: () => { void shell.openExternal('https://github.com/AndrewQng/DynamicRust'); },
        },
        { type: 'separator' },
        {
          label: 'Tiết kiệm RAM (áp dụng khi mở lại)',
          type: 'checkbox',
          checked: !existsSync(gpuFlag),
          click: item => {
            try {
              if (item.checked) rmSync(gpuFlag, { force: true });
              else writeFileSync(gpuFlag, '1');
            } catch {
              item.checked = !item.checked;
              dialog.showErrorBox('Haruna Music', 'Không lưu được tùy chọn tiết kiệm RAM.');
            }
          },
        },
        { role: 'quit', label: 'Thoát Haruna' },
      ],
    },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ]);
  Menu.setApplicationMenu(menu);
  app.once('before-quit', () => {
    quitting = true;
    clearTimeout(lyricsRefreshTimer);
    void stop();
  });
  if (lyricsPresetVersion < 1) {
    try {
      applyLyricsPreset();
    } catch {
      dialog.showErrorBox('Lời bài hát', 'Không áp dụng được kiểu lời Liquid Glass. Bạn có thể thử lại trong menu Haruna.');
    }
  }
  if (lyricsPresetVersion === 1) {
    try {
      const path = join(app.getPath('appData'), 'DynamicRust', 'config.json');
      const config = JSON.parse(readFileSync(path, 'utf8'));
      if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Invalid DynamicRust settings');
      const temporary = path + '.haruna.tmp';
      writeFileSync(temporary, JSON.stringify({ ...config, lyricsDynamicWidth: false, ...islandPerformance(config) }, null, 2), 'utf8');
      renameSync(temporary, path);
      lyricsPresetVersion = 3;
      savePreferences();
    } catch {
      dialog.showErrorBox('Dynamic Island', 'Không cập nhật được chiều rộng thanh lời. Bạn có thể áp dụng lại kiểu lời trong menu Haruna.');
    }
  }
  if (lyricsPresetVersion === 2) {
    try {
      const path = join(app.getPath('appData'), 'DynamicRust', 'config.json');
      const config = JSON.parse(readFileSync(path, 'utf8'));
      if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Invalid DynamicRust settings');
      const temporary = path + '.haruna.tmp';
      writeFileSync(temporary, JSON.stringify({ ...config, ...islandPerformance(config) }, null, 2), 'utf8');
      renameSync(temporary, path);
      lyricsPresetVersion = 3;
      savePreferences();
    } catch {
      dialog.showErrorBox('Dynamic Island', 'Không áp dụng được cấu hình tiết kiệm bộ nhớ. Bạn có thể thử lại trong menu Haruna.');
    }
  }
  if (enabled) start();
  return () => {
    clearTimeout(lyricsRefreshTimer);
    lyricsRefreshTimer = setTimeout(() => {
      if (!enabled || !child || quitting) return;
      void stop().then(() => start());
    }, 1500);
  };
}
