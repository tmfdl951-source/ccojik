/* Font preference: independent from employee and image data; Windows/macOS use the same faces. */
(() => {
  'use strict';
  const key = 'ccojik-desk-font';
  const fonts = {
    hyunok: ['KGE-Hyunok','강원교육현옥샘'],
    moduBold: ['KGE-ModuBold','강원교육모두 Bold'],
    moduLight: ['KGE-ModuLight','강원교육모두 Light'],
    saeum: ['KGE-Saeum','강원교육새음'],
    tteunteun: ['KGE-Tteunteun','강원교육튼튼'],
    system: ['', '기존 시스템 글꼴']
  };
  const DEFAULT_FONT = 'moduBold';
  const defaultRevisionKey = 'ccojik-desk-font-default-v2';
  let chosen = DEFAULT_FONT;
  let revision = 0;
  const valid = value => Object.hasOwn(fonts, value);
  try {
    const saved = localStorage.getItem(key);
    const migrated = localStorage.getItem(defaultRevisionKey);
    // v1.1.3 used Hyunok as its default. Move that old default once, preserving all other explicit choices.
    if (valid(saved) && (migrated || saved !== 'hyunok')) chosen = saved;
    if (!migrated) {
      localStorage.setItem(key, chosen);
      localStorage.setItem(defaultRevisionKey, '1');
    }
  } catch (_) {}
  // Packaged apps carry webfonts as embedded resources, so no CDN access is needed.
  // A missing stylesheet is harmless: installed fonts and the public webfont remain fallbacks.
  if (window.ccojikDesktop) {
    const embedded = document.createElement('link');
    embedded.rel = 'stylesheet';
    embedded.href = 'assets/fonts/embedded.css';
    embedded.addEventListener('load', () => sync());
    document.head.append(embedded);
  }
  function sync() {
    const [family, label] = fonts[chosen];
    document.documentElement.style.setProperty('--desk-font', family ? '"' + family + '", var(--desk-fallback)' : 'var(--desk-fallback)');
    document.documentElement.dataset.deskFont = chosen;
    const select = document.getElementById('desk-font-select');
    if (select) select.value = chosen;
    const name = document.getElementById('desk-font-name');
    if (name) name.textContent = label;
    const status = document.getElementById('desk-font-status');
    const request = ++revision;
    if (!status) return;
    if (!family) { status.textContent = '기존 글꼴 사용 중'; return; }
    status.textContent = '글꼴 불러오는 중…';
    document.fonts.load('16px "' + family + '"', '꼬직 DESK 123').then(faces => {
      if (request === revision) status.textContent = faces.length ? '글꼴 적용됨' : '글꼴을 불러오지 못해 기존 글꼴을 표시 중이에요.';
    }).catch(() => { if (request === revision) status.textContent = '글꼴을 불러오지 못해 기존 글꼴을 표시 중이에요.'; });
  }
  function set(value) {
    if (!valid(value)) return false;
    chosen = value;
    try { localStorage.setItem(key, value); } catch (_) {}
    sync();
    return true;
  }
  window.CCOJIK_FONTS = {list:Object.keys(fonts),get:()=>chosen,set,reset:()=>set(DEFAULT_FONT)};
  sync();
  document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('desk-font-select');
    if (select) select.addEventListener('change', () => set(select.value));
    document.getElementById('desk-font-reset')?.addEventListener('click', () => set(DEFAULT_FONT));
    sync();
  });
})();
