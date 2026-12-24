'use strict';

const { app, BrowserWindow, ipcMain, screen, shell, dialog, Menu } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');

const FULL_DEFAULT = { width: 400, height: 720 };
const COLLAPSED = { width: 270, height: 285 };
const LOCAL_HOST = '127.0.0.1';
const LOCAL_PORT = 43119;
const APP_ID = 'com.ccojik.desk';
const iconPath = () => app.isPackaged ? path.join(process.resourcesPath, 'branding', 'icon.ico') : path.join(__dirname, 'assets', 'icon.ico');
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

let win = null;
let fullBounds = null;
let collapsed = false;
let homeCompact = false;
let regularHeight = FULL_DEFAULT.height;
let server = null;
let updateTimer = null;
let updateDialogOpen = false;
let gesture = null;
let pinAnchor = null;
let correctingPin = false;

autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.allowPrerelease = false;

function checkForUpdates() {
  if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) return Promise.resolve(null);
  return autoUpdater.checkForUpdates().catch((err) => {
    console.warn('[updater] update check failed:', err && err.message ? err.message : err);
    return null;
  });
}

function setupAutoUpdater() {
  if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) return;

  autoUpdater.on('checking-for-update', () => {
    console.log('[updater] checking');
  });

  autoUpdater.on('update-available', (info) => {
    console.log('[updater] update available:', info && info.version);
  });

  autoUpdater.on('update-not-available', (info) => {
    console.log('[updater] up to date:', info && info.version);
  });

  autoUpdater.on('download-progress', (progress) => {
    const pct = progress && Number.isFinite(progress.percent)
      ? progress.percent.toFixed(1)
      : '?';
    console.log('[updater] downloading:', pct + '%');
  });

  autoUpdater.on('error', (err) => {
    console.warn('[updater] error:', err && err.message ? err.message : err);
  });

  autoUpdater.on('update-downloaded', async (info) => {
    if (updateDialogOpen) return;
    updateDialogOpen = true;
    try {
      const result = await dialog.showMessageBox(win || undefined, {
        type: 'info',
        title: '꼬직 DESK 업데이트',
        message: '새 버전 다운로드가 완료됐어요.',
        detail: `v${info.version}으로 업데이트하려면 앱을 재시작해주세요.\n월급·연차·최애 이미지 등 사용자 설정은 그대로 유지됩니다.`,
        buttons: ['지금 재시작', '나중에'],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });
      if (result.response === 0) {
        autoUpdater.quitAndInstall(false, true);
      }
    } finally {
      updateDialogOpen = false;
    }
  });

  setTimeout(checkForUpdates, 5000);
  updateTimer = setInterval(checkForUpdates, 6 * 60 * 60 * 1000);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function deskRoot() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'desk')
    : path.join(__dirname, '..', 'desk');
}

function localUrl() {
  return `http://${LOCAL_HOST}:${LOCAL_PORT}/widget.html`;
}

function safeFile(root, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname || '/');
  } catch {
    return null;
  }
  if (rel === '/' || rel === '') rel = '/widget.html';
  rel = rel.replace(/^\/+/, '');
  const full = path.resolve(root, rel);
  const base = path.resolve(root) + path.sep;
  if (full !== path.resolve(root) && !full.startsWith(base)) return null;
  return full;
}

function startLocalServer() {
  if (server) return Promise.resolve();
  const root = deskRoot();

  server = http.createServer((req, res) => {
    if (!req.url || !['GET', 'HEAD'].includes(req.method || 'GET')) {
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }

    const url = new URL(req.url, `http://${LOCAL_HOST}:${LOCAL_PORT}`);
    const file = safeFile(root, url.pathname);
    if (!file) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.stat(file, (statErr, stat) => {
      if (statErr || !stat.isFile()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }

      const ext = path.extname(file).toLowerCase();
      res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-cache');

      if (req.method === 'HEAD') {
        res.writeHead(200);
        res.end();
        return;
      }

      const stream = fs.createReadStream(file);
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end('Internal Server Error');
      });
      stream.pipe(res);
    });
  });

  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server = null;
      reject(err);
    };
    server.once('error', onError);
    server.listen(LOCAL_PORT, LOCAL_HOST, () => {
      server.off('error', onError);
      resolve();
    });
  });
}

function stopLocalServer() {
  if (!server) return;
  server.close();
  server = null;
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

// The pin locks the top-left desktop position as well as retaining always-on-top.
// Persist only the window lock separately from renderer/user data.
const pinPath=()=>path.join(app.getPath('userData'),'window-pin.json');
function loadPin(){
  try {
    const p=JSON.parse(fs.readFileSync(pinPath(),'utf8'));
    if(p.pinned&&Number.isInteger(p.x)&&Number.isInteger(p.y)){
      const area=screen.getDisplayNearestPoint({x:p.x,y:p.y}).workArea;
      if(p.x>=area.x&&p.y>=area.y&&p.x<area.x+area.width&&p.y<area.y+area.height)return {x:p.x,y:p.y};
      const safe=clampBounds({...FULL_DEFAULT,x:p.x,y:p.y});
      return {x:safe.x,y:safe.y};
    }
  }catch(_){}
  return null;
}
function persistPin(){
  try{fs.writeFileSync(pinPath(),JSON.stringify(pinAnchor?{pinned:true,...pinAnchor}:{pinned:false}));}
  catch(err){console.warn('[pin] unable to save window lock:',err.message);}
}
function windowState(){return {pinned:!!pinAnchor,collapsed};}
function setPinned(next,restore=false){
  if(!win||win.isDestroyed())return;
  const b=win.getBounds();
  pinAnchor=next?(restore&&pinAnchor?pinAnchor:{x:b.x,y:b.y}):null;
  gesture=null;
  win.setAlwaysOnTop(!!pinAnchor,'floating');
  win.setMovable(!pinAnchor);
  if(pinAnchor&&(b.x!==pinAnchor.x||b.y!==pinAnchor.y))win.setPosition(pinAnchor.x,pinAnchor.y);
  persistPin();
  win.webContents.send('desk:window-state',windowState());
}
function positionedBounds(bounds){
  if(!pinAnchor)return clampBounds(bounds);
  // App-controlled folding, resizing and home height may change size, never the anchor.
  const area=screen.getDisplayNearestPoint(pinAnchor).workArea;
  return {...bounds,...pinAnchor,width:Math.min(bounds.width,area.width),height:Math.min(bounds.height,area.height)};
}
function applyCollapsed(next) {
  if (!win || win.isDestroyed()) return;
  next = !!next;
  if (next === collapsed) return;

  if (next) {
    fullBounds = win.getBounds();
    collapsed = true;
    win.setMinimumSize(COLLAPSED.width, COLLAPSED.height);
    win.setResizable(false);
    const current = win.getBounds();
    win.setBounds(positionedBounds({
      x: current.x,
      y: current.y,
      width: COLLAPSED.width,
      height: COLLAPSED.height,
    }), true);
  } else {
    win.setResizable(true);
    win.setMinimumSize(320, homeCompact ? 400 : 600);
    const target = fullBounds ? {...fullBounds,x:win.getBounds().x,y:win.getBounds().y} : {
      ...win.getBounds(),
      width: FULL_DEFAULT.width,
      height: FULL_DEFAULT.height,
    };
    win.setBounds(positionedBounds(target), true);
  }

  collapsed = next;
  gesture = null;
  win.setIgnoreMouseEvents(false);
}

// The renderer reports its natural home height, not a viewport-dependent value.
function applyHomeHeight(value) {
  if (!win || win.isDestroyed() || collapsed || win.isMaximized() || win.isFullScreen()) return;
  const bounds = win.getBounds();
  if (value === null) {
    if (!homeCompact) return;
    homeCompact = false;
    win.setMinimumSize(320,600);
    win.setBounds(positionedBounds({...bounds,height:Math.max(600,regularHeight)}));
    return;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return;
  if (!homeCompact) regularHeight = Math.max(600,bounds.height);
  homeCompact = true;
  win.setMinimumSize(320,400);
  const height = Math.min(regularHeight,Math.max(400,Math.ceil(value)));
  if (Math.abs(bounds.height-height)>1) win.setBounds(positionedBounds({...bounds,height}));
}

function createWindow() {
  pinAnchor=loadPin();
  win = new BrowserWindow({
    ...(pinAnchor||{}),
    width: FULL_DEFAULT.width,
    height: FULL_DEFAULT.height,
    icon: iconPath(),
    minWidth: 320,
    minHeight: 600,
    maxWidth: 700,
    maxHeight: 1000,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: true, // full mode retains normal resizing; folded mode disables it
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: false,
    },
  });

  if (process.platform === 'win32' && app.isPackaged) win.setAppDetails({appId:APP_ID,appIconPath:process.execPath,appIconIndex:0});
  if(pinAnchor)setPinned(true,true);
  win.loadURL(localUrl());

  win.once('ready-to-show', () => {
    win.show();
  });

  win.on('resize', () => {
    if (!collapsed && win && !win.isDestroyed()) fullBounds = win.getBounds();
  });
  win.on('move', () => {
    if(!win||win.isDestroyed())return;
    const b=win.getBounds();
    if(pinAnchor&&(b.x!==pinAnchor.x||b.y!==pinAnchor.y)){
      if(!correctingPin){correctingPin=true;win.setBounds({...b,...pinAnchor});setImmediate(()=>{correctingPin=false;});}
      return;
    }
    if(!collapsed)fullBounds=b;
  });
  win.on('closed', () => {
    win = null;
  });

  win.webContents.on('did-start-navigation', () => { gesture = null; win?.setIgnoreMouseEvents(false); });
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== localUrl()) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

ipcMain.on('desk:home-height', (event, height) => {
  if (win && event.sender === win.webContents) applyHomeHeight(height);
});

ipcMain.on('desk:set-collapsed', (event, value) => {
  if (win && event.sender === win.webContents) applyCollapsed(value);
});

ipcMain.on('desk:window-gesture', (event, payload) => {
  if (!win || event.sender !== win.webContents || !payload) return;
  const {action, kind, dx, dy} = payload;
  if(kind==='move'&&pinAnchor){gesture=null;return;}
  if (action === 'start') {
    if ((kind === 'move' && collapsed) || (kind === 'resize' && !collapsed)) gesture = {kind,bounds:win.getBounds()};
    return;
  }
  if (action === 'end') { gesture = null; return; }
  if (action !== 'move' || !gesture || gesture.kind !== kind || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
  const b = gesture.bounds;
  if (kind === 'move' && collapsed) {
    win.setBounds(positionedBounds({...b,x:Math.round(b.x+dx),y:Math.round(b.y+dy)}));
  } else if (kind === 'resize' && !collapsed) {
    win.setBounds(positionedBounds({...b,width:Math.max(320,Math.min(700,Math.round(b.width+dx))),height:Math.max(homeCompact?400:600,Math.min(1000,Math.round(b.height+dy)))}));
  }
});

ipcMain.on('desk:mini-pass-through', (event, ignore) => {
  if (win && event.sender === win.webContents && collapsed && !gesture) win.setIgnoreMouseEvents(!!ignore,{forward:true});
});

ipcMain.on('desk:mini-menu', event => {
  if (!win || event.sender !== win.webContents || !collapsed) return;
  win.setIgnoreMouseEvents(false);
  Menu.buildFromTemplate([
    {label:'펼치기',click:()=>win?.webContents.send('desk:expand-mini')},
    {label:'위치 고정 (항상 위)',type:'checkbox',checked:!!pinAnchor,click:item=>setPinned(item.checked)},
    {label:'최소화',click:()=>win?.minimize()},
    {label:'닫기',click:()=>win?.close()}
  ]).popup({window:win});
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
    setPinned(!pinAnchor);
    return { ok: true, ...windowState() };
  }
  return { ok: false };
});

ipcMain.handle('desk:get-window-state', windowState);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  app.whenReady().then(async () => {
    try {
      await startLocalServer();
      createWindow();
      setupAutoUpdater();
    } catch (err) {
      dialog.showErrorBox(
        '꼬직 DESK 실행 오류',
        '위젯을 시작하지 못했습니다. 다른 꼬직 DESK 창을 닫고 다시 실행해주세요.'
      );
      app.quit();
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('before-quit', () => {
  if (updateTimer) clearInterval(updateTimer);
  updateTimer = null;
  stopLocalServer();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
