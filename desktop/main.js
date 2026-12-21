'use strict';

const { app, BrowserWindow, ipcMain, screen, shell } = require('electron');
const path = require('node:path');

const FULL_DEFAULT = { width: 400, height: 720 };
const COLLAPSED = { width: 270, height: 340 };

let win = null;
let fullBounds = null;
let collapsed = false;

function widgetPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'desk', 'widget.html')
    : path.join(__dirname, '..', 'desk', 'widget.html');
}

function clampBounds(bounds) {
  const display = screen.getDisplayMatching(bounds);
  const area = display.workArea;
  const width = Math.min(bounds.width, area.width);
  const height = Math.min(bounds.height, area.height);
  const x = Math.min(Math.max(bounds.x, area.x), area.x + area.width - width);
  const y = Math.min(Math.max(bounds.y, area.y), area.y + area.height - height);
  return { x, y, width, height };
}

function applyCollapsed(next) {
  if (!win || win.isDestroyed()) return;
  next = !!next;
  if (next === collapsed) return;

  if (next) {
    fullBounds = win.getBounds();
    win.setResizable(false);
    const current = win.getBounds();
    win.setBounds(clampBounds({
      x: current.x,
      y: current.y,
      width: COLLAPSED.width,
      height: COLLAPSED.height,
    }), true);
  } else {
    win.setResizable(true);
    const target = fullBounds || {
      ...win.getBounds(),
      width: FULL_DEFAULT.width,
      height: FULL_DEFAULT.height,
    };
    win.setBounds(clampBounds(target), true);
  }

  collapsed = next;
}

function createWindow() {
  win = new BrowserWindow({
    width: FULL_DEFAULT.width,
    height: FULL_DEFAULT.height,
    minWidth: 320,
    minHeight: 600,
    maxWidth: 700,
    maxHeight: 1000,
    frame: false,
    transparent: false,
    backgroundColor: '#f7f3fb',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: true,
    },
  });

  win.loadFile(widgetPath());

  win.once('ready-to-show', () => {
    win.show();
  });

  win.on('resize', () => {
    if (!collapsed && win && !win.isDestroyed()) fullBounds = win.getBounds();
  });
  win.on('move', () => {
    if (!collapsed && win && !win.isDestroyed()) fullBounds = win.getBounds();
  });
  win.on('closed', () => {
    win = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

ipcMain.on('desk:set-collapsed', (_event, value) => {
  applyCollapsed(value);
});

ipcMain.handle('desk:window-action', (_event, action) => {
  if (!win || win.isDestroyed()) return { ok: false };

  if (action === 'minimize') {
    win.minimize();
    return { ok: true };
  }
  if (action === 'close') {
    win.close();
    return { ok: true };
  }
  if (action === 'toggle-pin') {
    const next = !win.isAlwaysOnTop();
    win.setAlwaysOnTop(next, 'floating');
    return { ok: true, pinned: next };
  }
  return { ok: false };
});

ipcMain.handle('desk:get-window-state', () => ({
  pinned: !!(win && !win.isDestroyed() && win.isAlwaysOnTop()),
  collapsed,
}));

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
