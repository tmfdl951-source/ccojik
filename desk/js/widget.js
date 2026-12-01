/* 위젯 셸 — 화면 전환 + 홈/꾸미기/설정 렌더.
   회사어·복붙·캘린더는 기존 모듈(translator/clipboard/calendar)을 그대로 쓴다. */
(function (DESK) {
  'use strict';

  const { $, $$, el, setText, toast, toMinutes, formatDuration, formatWon } = DESK.ui;

  // 상단 요약이 홈 역할을 하므로 별도 홈 화면은 없다
  const SCREENS = ['translator', 'clip', 'calendar', 'theme', 'settings'];
  const TAX_LABEL = { gross: '세전', net: '세후' };

  let current = 'translator';
  let stage = null;
  let timer = 0;

  // ---- 화면 전환 ----
  function show(name) {
    if (!SCREENS.includes(name)) return;
    current = name;
    SCREENS.forEach((s) => {
      const box = $('#screen-' + s);
      if (box) box.hidden = s !== name;
    });
    $$('.tab').forEach((b) => {
      const on = b.dataset.screen === name;
      b.classList.toggle('is-on', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    $$('.hbtn').forEach((b) => b.classList.toggle('is-on', b.dataset.screen === name));
    $('#content-panel').scrollTop = 0;

    if (name === 'calendar') { DESK.calendar.repaint(); renderCalendarFoot(); }
    if (name === 'theme') renderThemes();
    if (name === 'settings') fillSettings();
  }

  // ---- 상단 요약 (항상 갱신) ----
  function renderSummary() {
    const state = DESK.store.get();
    const now = new Date();
    const d = DESK.salary.compute(now, state);
    const nowMin = now.getHours() * 60 + now.getMinutes();

    if (d.phase === 'weekend') {
      setText($('#w-label'), '오늘은');
      setText($('#w-time'), '쉬는 날');
    } else if (d.phase === 'before') {
      setText($('#w-label'), '출근까지');
      setText($('#w-time'), formatDuration(toMinutes(state.work.start) - nowMin));
    } else if (d.phase === 'after') {
      setText($('#w-label'), '오늘 근무');
      setText($('#w-time'), '끝났어요');
    } else {
      setText($('#w-label'), '퇴근까지');
      setText($('#w-time'), formatDuration(d.leftMinutes));
    }

    setText($('#w-tax'), '(' + (TAX_LABEL[state.salary.taxMode] || '세전') + ')');
    setText($('#w-amount'), formatWon(d.earned));
    setText($('#w-start'), state.work.start);
    setText($('#w-end'), state.work.end);

    const pct = Math.round(d.progress * 100);
    $('#w-fill').style.width = pct + '%';
    $('#w-dot').style.left = pct + '%';
    $('#w-bar').setAttribute('aria-valuenow', String(pct));

    const dday = d.paydayDays === 0 ? '월급일 오늘!' : '월급일 D-' + d.paydayDays;
    setText($('#w-info'), dday + ' · 오늘 ' + pct + '% · 근무 ' + formatDuration(d.worked));
    setText($('#w-status'), d.status);

    if (stage) stage.set(d.activity);
  }

  // ---- 캘린더 하단 정보 ----
  function renderCalendarFoot() {
    const state = DESK.store.get();
    const now = new Date();
    const d = DESK.salary.compute(now, state);
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    setText($('#cal-today'),
      now.getMonth() + 1 + '월 ' + now.getDate() + '일 ' + days[now.getDay()] + '요일');
    setText($('#cal-note'),
      (d.paydayDays === 0 ? '오늘이 월급일이에요' : '월급일까지 ' + d.paydayDays + '일') +
      ' · 남은 연차 ' + state.leave + '일');
  }

  // ---- 꾸미기 ----
  function renderThemes() {
    const box = $('#theme-grid');
    const cur = DESK.store.get().theme;
    box.innerHTML = '';
    DESK.panels.THEMES.forEach((t) => {
      const b = el('button', 'theme-item');
      b.type = 'button';
      b.setAttribute('aria-pressed', t.key === cur ? 'true' : 'false');
      b.setAttribute('aria-label', t.name + ' 테마');
      const sw = el('span', 'theme-swatch');
      t.colors.forEach((c) => {
        const i = el('i');
        i.style.background = c;
        sw.appendChild(i);
      });
      b.appendChild(sw);
      b.appendChild(el('span', 'theme-name', t.name));
      b.addEventListener('click', () => {
        DESK.store.update((s) => { s.theme = t.key; });
        document.documentElement.dataset.theme = t.key;
        renderThemes();
      });
      box.appendChild(b);
    });
  }

  // ---- 설정 ----
  function renderTaxChips() {
    const box = $('#chips-tax');
    const cur = DESK.store.get().salary.taxMode || 'gross';
    box.innerHTML = '';
    ['gross', 'net'].forEach((key) => {
      const b = el('button', 'chip', TAX_LABEL[key]);
      b.type = 'button';
      b.setAttribute('aria-pressed', key === cur ? 'true' : 'false');
      b.addEventListener('click', () => {
        DESK.store.update((s) => { s.salary.taxMode = key; });
        renderTaxChips();
        renderSummary();
      });
      box.appendChild(b);
    });
  }

  function fillSettings() {
    const s = DESK.store.get();
    const f = $('#settings-form');
    f.monthly.value = s.salary.monthly;
    f.workDays.value = s.salary.workDays;
    f.payday.value = s.salary.payday;
    f.start.value = s.work.start;
    f.end.value = s.work.end;
    f.lunchStart.value = s.work.lunchStart;
    f.lunchEnd.value = s.work.lunchEnd;
    f.leave.value = s.leave;
    $('#settings-error').hidden = true;
    renderTaxChips();
  }

  function saveSettings(e) {
    e.preventDefault();
    const f = e.target;
    const start = f.start.value;
    const end = f.end.value;
    const ls = f.lunchStart.value;
    const le = f.lunchEnd.value;
    // 출근 < 퇴근, 점심 시작 <= 점심 종료
    if (!start || !end || toMinutes(end) <= toMinutes(start) ||
        (ls && le && toMinutes(le) < toMinutes(ls))) {
      $('#settings-error').hidden = false;
      return;
    }
    $('#settings-error').hidden = true;
    DESK.store.update((s) => {
      s.salary.monthly = Math.max(0, Number(f.monthly.value) || 0);
      s.salary.workDays = Math.min(31, Math.max(1, Number(f.workDays.value) || 1));
      s.salary.payday = Math.min(31, Math.max(1, Number(f.payday.value) || 1));
      s.work.start = start;
      s.work.end = end;
      s.work.lunchStart = ls || '00:00';
      s.work.lunchEnd = le || '00:00';
      s.leave = Math.max(0, Number(f.leave.value) || 0);
    });
    DESK.calendar.repaint();
    toast('저장했어요');
    show('translator');
  }

  function resetAll() {
    if (!window.confirm('저장한 설정과 복붙 문구가 모두 사라집니다. 초기화할까요?')) return;
    DESK.store.reset();
    document.documentElement.dataset.theme = DESK.store.get().theme;
    DESK.clipboard.repaint();
    DESK.calendar.repaint();
    fillSettings();
    toast('초기화했어요');
    show('translator');
  }

  // ---- 시작 ----
  function boot() {
    DESK.store.load();
    document.documentElement.dataset.theme = DESK.store.get().theme;

    stage = DESK.characters.stage($('#w-char'));

    // 기존 모듈 그대로 사용 (같은 id 를 위젯 마크업에 심어두었다)
    DESK.translator.init();
    DESK.clipboard.init();
    DESK.calendar.init();

    $$('[data-screen]').forEach((btn) => {
      btn.addEventListener('click', () => show(btn.dataset.screen));
    });
    $('#settings-form').addEventListener('submit', saveSettings);
    $('#reset-btn').addEventListener('click', resetAll);

    show('translator');
    renderSummary();
    clearInterval(timer);
    timer = setInterval(renderSummary, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window.DESK);
