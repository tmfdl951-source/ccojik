'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ccojikDesktop', {
  setCollapsed(value) {
    ipcRenderer.send('desk:set-collapsed', !!value);
  },
  windowAction(action) {
    return ipcRenderer.invoke('desk:window-action', action);
  },
  getWindowState() {
    return ipcRenderer.invoke('desk:get-window-state');
  },
});

function makeButton(text, label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'hbtn desktop-window-btn';
  button.textContent = text;
  button.setAttribute('aria-label', label);
  button.addEventListener('click', onClick);
  return button;
}

window.addEventListener('DOMContentLoaded', async () => {
  document.documentElement.classList.add('is-desktop-app');

  const actions = document.querySelector('.app-header-actions');
  if (actions) {
    const pin = makeButton('고정', '항상 위에 고정', async () => {
      const result = await ipcRenderer.invoke('desk:window-action', 'toggle-pin');
      pin.classList.toggle('is-on', !!(result && result.pinned));
      pin.textContent = result && result.pinned ? '고정됨' : '고정';
    });
    pin.id = 'desktop-pin-btn';

    const minimize = makeButton('—', '최소화', () => {
      ipcRenderer.invoke('desk:window-action', 'minimize');
    });
    const close = makeButton('×', '닫기', () => {
      ipcRenderer.invoke('desk:window-action', 'close');
    });
    close.classList.add('desktop-close-btn');

    actions.append(pin, minimize, close);

    const state = await ipcRenderer.invoke('desk:get-window-state');
    pin.classList.toggle('is-on', !!(state && state.pinned));
    pin.textContent = state && state.pinned ? '고정됨' : '고정';
  }

  const app = document.getElementById('app');
  if (!app) return;

  const syncCollapsed = () => {
    const isCollapsed = app.classList.contains('is-collapsed');
    ipcRenderer.send('desk:set-collapsed', isCollapsed);
  };

  syncCollapsed();
  const observer = new MutationObserver((records) => {
    if (records.some((r) => r.type === 'attributes' && r.attributeName === 'class')) {
      syncCollapsed();
    }
  });
  observer.observe(app, { attributes: true, attributeFilter: ['class'] });

  const style = document.createElement('style');
  style.textContent = [
    '.is-desktop-app body{background:transparent!important;}',
    '.is-desktop-app .app{width:100%!important;height:100dvh!important;max-width:none!important;max-height:none!important;border-radius:0!important;box-shadow:none!important;border:0!important;}',
    '.is-desktop-app .desktop-window-btn{min-width:28px;padding:0 7px;font-weight:600;}',
    '.is-desktop-app .desktop-close-btn:hover{background:#d94b5b!important;color:white!important;}',
    '.is-desktop-app .app.is-collapsed{width:100%!important;height:100dvh!important;}',
    '.is-desktop-app .app.is-collapsed .app-header{min-height:34px;}',
    '.is-desktop-app .app.is-collapsed .desktop-window-btn:not(#desktop-pin-btn){display:inline-flex!important;}',
    '.is-desktop-app .app.is-collapsed #desktop-pin-btn{display:none!important;}'
  ].join('');
  document.head.appendChild(style);

  const home = document.getElementById('screen-home');
  const grid = document.getElementById('home-grid');
  const header = document.querySelector('.app-header');
  if (!home || !grid || !header) return;
  let frame = 0, previous;
  function syncHomeHeight() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (app.classList.contains('is-collapsed')) { previous=undefined; return; }
      const isHome = app.dataset.screen === 'home' && !grid.classList.contains('editing') && !home.hidden;
      const height = isHome ? Math.ceil(home.scrollHeight + header.offsetHeight + 2) : null;
      if (height !== previous) { previous=height; ipcRenderer.send('desk:home-height',height); }
    });
  }
  const resize = new ResizeObserver(syncHomeHeight);
  resize.observe(home);
  resize.observe(header);
  resize.observe(grid);
  const changes = new MutationObserver(syncHomeHeight);
  changes.observe(app,{attributes:true,attributeFilter:['class','data-screen']});
  changes.observe(grid,{attributes:true,attributeFilter:['class']});
  syncHomeHeight();
});
