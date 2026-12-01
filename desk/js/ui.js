/* 공용 유틸 + 토스트 */
window.DESK = window.DESK || {};

(function (DESK) {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // 같은 값이면 DOM 을 건드리지 않는다 (불필요한 rerender 방지)
  function setText(node, value) {
    if (node && node.textContent !== value) node.textContent = value;
  }

  let toastTimer = null;
  function toast(message) {
    const box = $('#toast');
    if (!box) return;
    box.textContent = message;
    box.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.remove('is-on'), 1400);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (err) {
      /* 아래 폴백으로 */
    }
    // file:// 이나 구형 환경 폴백
    const ta = el('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (err) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  // "09:00" <-> 분
  const toMinutes = (hhmm) => {
    const [h, m] = String(hhmm || '0:0').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const toHHMM = (min) => {
    const h = Math.floor(min / 60) % 24;
    const m = min % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  };
  const formatDuration = (min) => {
    const v = Math.max(0, Math.round(min));
    const h = Math.floor(v / 60);
    const m = v % 60;
    if (h > 0 && m > 0) return h + '시간 ' + m + '분';
    if (h > 0) return h + '시간';
    return m + '분';
  };
  const formatWon = (value) => Math.round(value).toLocaleString('ko-KR');

  DESK.ui = { $, $$, el, setText, toast, copyText, toMinutes, toHHMM, formatDuration, formatWon };
})(window.DESK);
