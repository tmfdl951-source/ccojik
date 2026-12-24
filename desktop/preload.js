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

  let pinned=false;
  const actions = document.querySelector('.app-header-actions');
  if (actions) {
    const pin = makeButton('고정', '위치 고정 (항상 위)', async () => {
      const result = await ipcRenderer.invoke('desk:window-action', 'toggle-pin');
      syncPin(result);
    });
    function syncPin(state){
      pinned=!!state?.pinned;
      document.documentElement.classList.toggle('desk-position-locked',pinned);
      pin.classList.toggle('is-on',pinned);
      pin.textContent=pinned?'고정됨':'고정';
      pin.setAttribute('aria-pressed',String(pinned));
      pin.title=pinned?'위치 잠금 해제':'현재 위치 잠금 및 항상 위에 표시';
    }
    ipcRenderer.on('desk:window-state',(_event,state)=>syncPin(state));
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
    syncPin(state);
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
    '.is-desktop-app,.is-desktop-app body{background:transparent!important;}',
    '.is-desktop-app .app{width:100%!important;height:100dvh!important;max-width:none!important;max-height:none!important;border-radius:0!important;box-shadow:none!important;border:0!important;}',
    '.is-desktop-app .desktop-window-btn{min-width:28px;padding:0 7px;font-weight:600;}',
    '.is-desktop-app .desktop-close-btn:hover{background:#d94b5b!important;color:white!important;}',
    '.is-desktop-app .app.is-collapsed{background:transparent!important;overflow:visible!important;width:100%!important;height:100dvh!important;}',
    '.is-desktop-app .app.is-collapsed .summary{background:transparent!important;border:0!important;box-shadow:none!important;padding:12px 10px 16px!important;overflow:visible!important;}',
    '.is-desktop-app .app.is-collapsed .app-header,.is-desktop-app .app.is-collapsed .char-name,.is-desktop-app .app.is-collapsed .deco-layer,.is-desktop-app .app.is-collapsed .home-dock{display:none!important;}',
    '.is-desktop-app .app.is-collapsed .mini-bubble{cursor:pointer;-webkit-app-region:no-drag;user-select:none;}',
    '.is-desktop-app .app.is-collapsed .character-box{cursor:grab;-webkit-app-region:no-drag;touch-action:none;user-select:none;}',
    '.is-desktop-app .app.is-collapsed .character-box:active{cursor:grabbing;}',
    '.is-desktop-app .app.is-collapsed .character-box img{pointer-events:none;}',
    '.is-desktop-app .desk-resize{position:fixed;right:0;bottom:0;width:12px;height:12px;z-index:9999;cursor:nwse-resize;-webkit-app-region:no-drag;touch-action:none;}',
    '.is-desktop-app .app.is-collapsed .desk-resize{display:none;}',
    '.desk-position-locked .app-header{-webkit-app-region:no-drag!important;}',
    '.desk-position-locked .app.is-collapsed .character-box,.desk-position-locked .app.is-collapsed .character-box:active{cursor:pointer!important;}'
  ].join('');
  document.head.appendChild(style);

  const bubble = app.querySelector('.mini-bubble');
  const character = app.querySelector('.character-box');
  const expand = () => { if (app.classList.contains('is-collapsed')) document.getElementById('fold-btn').click(); };
  ipcRenderer.on('desk:expand-mini',expand);
  for (const node of [bubble,character]) {
    node.addEventListener('keydown',e=>{if(app.classList.contains('is-collapsed')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();expand();}});
  }
  bubble.addEventListener('click',expand);
  const updateMiniAccessibility=()=>{
    const on=app.classList.contains('is-collapsed');
    for(const node of [bubble,character]){node.tabIndex=on?0:-1;node.title=on?'클릭하여 펼치기':'';if(on){node.setAttribute('role','button');node.setAttribute('aria-label','위젯 펼치기');}else{node.removeAttribute('role');node.removeAttribute('aria-label');}}
    if(!on)bubble.setAttribute('role','status');
  };
  new MutationObserver(updateMiniAccessibility).observe(app,{attributes:true,attributeFilter:['class']});
  updateMiniAccessibility();
  const grip=document.createElement('div');grip.className='desk-resize';grip.setAttribute('aria-label','창 크기 조절');app.appendChild(grip);
  let tracking=false;
  function gesture(target,kind,click){
    target.addEventListener('pointerdown',e=>{
      if(e.button!==0||(kind==='move')!==app.classList.contains('is-collapsed'))return;
      e.preventDefault();target.setPointerCapture(e.pointerId);tracking=true;
      const x=e.screenX,y=e.screenY;let moved=false;
      ipcRenderer.send('desk:window-gesture',{action:'start',kind});
      const move=ev=>{
        const dx=ev.screenX-x,dy=ev.screenY-y;
        if(Math.abs(dx)+Math.abs(dy)>4)moved=true;
        if(moved&&!(kind==='move'&&pinned))ipcRenderer.send('desk:window-gesture',{action:'move',kind,dx,dy});
      };
      const finish=ev=>{
        target.removeEventListener('pointermove',move);target.removeEventListener('pointerup',finish);target.removeEventListener('pointercancel',finish);
        tracking=false;ipcRenderer.send('desk:window-gesture',{action:'end',kind});
        if(!moved&&ev.type==='pointerup'&&click)click();
      };
      target.addEventListener('pointermove',move);target.addEventListener('pointerup',finish);target.addEventListener('pointercancel',finish);
    });
  }
  gesture(character,'move',expand);gesture(grip,'resize');
  document.addEventListener('contextmenu',e=>{if(app.classList.contains('is-collapsed')){e.preventDefault();ipcRenderer.send('desk:mini-menu');}});
  let passThrough=false;
  document.addEventListener('mousemove',e=>{
    if(!app.classList.contains('is-collapsed')||tracking)return;
    const hit=[bubble,character].some(node=>{const r=node.getBoundingClientRect();return r.width>0&&r.height>0&&e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;});
    if(passThrough===hit){passThrough=!hit;ipcRenderer.send('desk:mini-pass-through',passThrough);}
  });
  new MutationObserver(()=>{if(!app.classList.contains('is-collapsed'))passThrough=false;}).observe(app,{attributes:true,attributeFilter:['class']});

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
