import { app, dialog, Menu, shell } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function installDynamicIsland() {
  if (process.platform !== 'win32') return;
  const preferences = join(app.getPath('userData'), 'dynamic-island.json');
  const directory = app.isPackaged
    ? join(process.resourcesPath, 'dynamic-rust')
    : join(app.getAppPath(), 'desktop', 'vendor', 'dynamic-rust');
  let enabled = true;
  let child: ChildProcess | null = null;
  try {
    enabled = JSON.parse(readFileSync(preferences, 'utf8')).enabled !== false;
  } catch {}

  function stop() {
    if (child && child.exitCode === null) child.kill();
    child = null;
  }

  function start() {
    if (child) return;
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
          click: item => {
            enabled = item.checked;
            try {
              writeFileSync(preferences, JSON.stringify({ enabled }), 'utf8');
            } catch {
              dialog.showErrorBox('Dynamic Island', 'Không lưu được cài đặt Dynamic Island.');
            }
            if (enabled) start();
            else stop();
          },
        },
        { label: 'Hiện Dynamic Island', click: start },
        {
          label: 'DynamicRust — AndrewQng',
          click: () => { void shell.openExternal('https://github.com/AndrewQng/DynamicRust'); },
        },
        { type: 'separator' },
        { role: 'quit', label: 'Thoát Haruna' },
      ],
    },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ]);
  Menu.setApplicationMenu(menu);
  app.once('before-quit', stop);
  if (enabled) start();
}
