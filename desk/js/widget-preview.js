/* 위젯 미리보기 — 메인 DESK 와 같은 localStorage 설정, 같은 계산(DESK.salary.compute)을 쓴다. */
(function (DESK) {
  'use strict';

  const { $, $$, setText, toMinutes, formatDuration, formatWon } = DESK.ui;

  let stage = null;
  let override = null; // ?debug=1 에서 고른 상태
  let timer = 0;

  function render() {
    const state = DESK.store.get();
    const now = new Date();
    const data = DESK.salary.compute(now, state);

    // 상단 문구: 출근 전이면 출근까지, 근무 중이면 퇴근까지
    const nowMin = now.getHours() * 60 + now.getMinutes();
    if (data.phase === 'weekend') {
      setText($('#w-label'), '오늘은');
      setText($('#w-time'), '쉬는 날');
    } else if (data.phase === 'before') {
      setText($('#w-label'), '출근까지');
      setText($('#w-time'), formatDuration(toMinutes(state.work.start) - nowMin));
    } else if (data.phase === 'after') {
      setText($('#w-label'), '오늘 근무');
      setText($('#w-time'), '끝났어요');
    } else {
      setText($('#w-label'), '퇴근까지');
      setText($('#w-time'), formatDuration(data.leftMinutes));
    }

    setText($('#w-start'), state.work.start);
    setText($('#w-end'), state.work.end);
    setText($('#w-amount'), formatWon(data.earned));

    const pct = Math.round(data.progress * 100);
    setText($('#w-rate'), pct + '%');
    $('#w-fill').style.width = pct + '%';
    $('#w-dot').style.left = pct + '%';
    $('#w-bar').setAttribute('aria-valuenow', String(pct));

    if (stage) stage.set(override || data.activity);
  }

  function initDebug() {
    const on = new URLSearchParams(location.search).get('debug') === '1';
    const bar = $('#debug-bar');
    if (!on) return;
    bar.hidden = false;
    bar.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-state]');
      if (!btn) return;
      override = btn.dataset.state === 'auto' ? null : btn.dataset.state;
      $$('.debug-btn').forEach((b) => b.classList.toggle('is-on', b === btn));
      render();
    });
  }

  function boot() {
    DESK.store.load();
    document.documentElement.dataset.theme = DESK.store.get().theme;
    stage = DESK.characters.stage($('#w-char'));
    initDebug();
    render();
    clearInterval(timer);
    timer = setInterval(render, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window.DESK);
