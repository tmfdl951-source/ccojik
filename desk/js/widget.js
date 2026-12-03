/* 위젯 셸 — 화면 전환 + 상단 요약 + 꾸미기(테마·캐릭터) + 설정 + 연차 등록.
   회사어·복붙·캘린더는 기존 모듈(translator/clipboard/calendar)을 그대로 쓴다. */
(function (DESK) {
  'use strict';

  const { $, $$, el, setText, toast, toMinutes, formatDuration, formatWon } = DESK.ui;

  // 상단 요약이 홈 역할을 하므로 별도 홈 화면은 없다
  const SCREENS = ['translator', 'clip', 'calendar', 'theme', 'settings'];
  const TAX_LABEL = { gross: '세전', net: '세후' };
  const SCALES = [
    { key: 'small', label: '작게', value: 0.8 },
    { key: 'normal', label: '보통', value: 1 },
    { key: 'large', label: '크게', value: 1.2 },
  ];
  const MAX_UPLOAD = 5 * 1024 * 1024;
  const OK_TYPES = ['image/png', 'image/webp', 'image/jpeg'];
  const THEMES = [
    { key: 'lavender', name: 'Lavender', colors: ['#f7f3fb', '#efe7fa', '#8d77b5'] },
    { key: 'cream-pink', name: 'Cream Pink', colors: ['#fdf5f7', '#fdeaf1', '#bd7089'] },
    { key: 'mint', name: 'Mint', colors: ['#f1f8f5', '#eaf6f1', '#4f8f77'] },
    { key: 'butter', name: 'Butter Yellow', colors: ['#fdf9ee', '#fff4d9', '#a07f3c'] },
    { key: 'sky', name: 'Sky Blue', colors: ['#f2f7fc', '#e7f0fa', '#4f7da8'] },
    { key: 'mocha', name: 'Mocha Beige', colors: ['#f8f6f1', '#f0e9df', '#8a705a'] },
  ];

  let current = 'translator';
  let stage = null;
  let previewStage = null;
  let timer = 0;

  let dbOk = false;
  let customs = [];               // IndexedDB 에 있는 내 캐릭터 목록
  const urls = new Map();         // id -> objectURL
  let sheetDate = null;           // 연차 팝업이 보고 있는 날짜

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
    if (name === 'theme') renderDressUp();
    if (name === 'settings') fillSettings();
  }

  // ---- 캐릭터 ----
  function charSettings() {
    return DESK.store.get().characterSettings;
  }

  function customUrl(id) {
    return urls.get(id) || null;
  }

  /** 현재 설정대로 홈/미리보기 캐릭터를 갱신한다 */
  function applyCharacter(activity) {
    const s = charSettings();
    const spec = DESK.characters.resolve(s, activity, customUrl(s.selectedId));
    const none = spec.type === 'none';
    $('#summary').classList.toggle('no-char', none);
    if (stage) { stage.set(spec); stage.transform(s); }
    if (previewStage) { previewStage.set(spec); previewStage.transform(s); }
    const pv = $('#preview');
    if (pv) pv.classList.toggle('no-char', none);
  }

  /** IndexedDB 목록을 다시 읽고 objectURL 을 맞춘다 */
  function refreshCustoms() {
    if (!dbOk) { customs = []; return Promise.resolve(); }
    return DESK.db.list().then((rows) => {
      customs = rows;
      const alive = new Set(rows.map((r) => r.id));
      urls.forEach((url, id) => {
        if (!alive.has(id)) { URL.revokeObjectURL(url); urls.delete(id); }
      });
      rows.forEach((r) => {
        if (!urls.has(r.id)) urls.set(r.id, URL.createObjectURL(r.blob));
      });
      // 고른 이미지가 사라졌으면 기본 캐릭터로 되돌린다 (깨진 이미지 방지)
      const s = charSettings();
      if (s.type === 'custom' && !alive.has(s.selectedId)) {
        DESK.store.update((st) => {
          st.characterSettings.type = 'default';
          st.characterSettings.selectedId = 'dog';
        });
      }
    }).catch(() => { customs = []; });
  }

  function selectCharacter(type, id) {
    DESK.store.update((s) => {
      s.characterSettings.type = type;
      s.characterSettings.selectedId = type === 'custom' ? id : (type === 'default' ? 'dog' : null);
    });
    renderCharGrid();
    const adjust = $('#char-adjust');
    if (adjust) adjust.hidden = type === 'none';
    renderSummary();
  }

  function renderCharGrid() {
    const box = $('#char-grid');
    if (!box) return;
    const s = charSettings();
    box.innerHTML = '';

    const items = [
      { type: 'none', id: null, name: '없음' },
      { type: 'default', id: 'dog', name: '기본 강아지' },
    ].concat(customs.map((c, i) => ({ type: 'custom', id: c.id, name: '내 캐릭터 ' + (i + 1) })));

    items.forEach((item) => {
      const wrap = el('div', 'char-cell');
      const b = el('button', 'char-pick');
      b.type = 'button';
      const on = item.type === s.type && (item.type !== 'custom' || item.id === s.selectedId);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.setAttribute('aria-label', item.name);

      if (item.type === 'none') {
        b.innerHTML = '<span class="char-none">없음</span>';
      } else if (item.type === 'default') {
        b.innerHTML = '<img class="char-thumb" alt="" src="assets/characters/web/1x/dog-working.webp">';
      } else {
        b.innerHTML = '<img class="char-thumb" alt="" src="' + urls.get(item.id) + '">';
      }
      if (on) b.innerHTML += '<span class="char-check" aria-hidden="true">✓</span>';
      b.addEventListener('click', () => selectCharacter(item.type, item.id));
      wrap.appendChild(b);
      wrap.appendChild(el('span', 'char-cap', item.name));

      if (item.type === 'custom') {
        const del = el('button', 'char-del');
        del.type = 'button';
        del.textContent = '×';
        del.setAttribute('aria-label', item.name + ' 삭제');
        del.addEventListener('click', () => {
          DESK.db.remove(item.id)
            .then(refreshCustoms)
            .then(() => { renderCharGrid(); renderSummary(); toast('삭제했어요'); })
            .catch(() => toast('삭제하지 못했어요'));
        });
        wrap.appendChild(del);
      }
      box.appendChild(wrap);
    });
  }

  function renderScaleChips() {
    const box = $('#chips-scale');
    if (!box) return;
    const cur = DESK.characters.clampScale(charSettings().scale);
    box.innerHTML = '';
    SCALES.forEach((sc) => {
      const b = el('button', 'chip', sc.label);
      b.type = 'button';
      b.setAttribute('aria-pressed', Math.abs(cur - sc.value) < 0.01 ? 'true' : 'false');
      b.addEventListener('click', () => {
        DESK.store.update((s) => { s.characterSettings.scale = sc.value; });
        renderScaleChips();
        renderSummary();
      });
      box.appendChild(b);
    });
  }

  function syncSliders() {
    const s = charSettings();
    $('#char-x').value = String(DESK.characters.clampOffset(s.offsetX));
    $('#char-y').value = String(DESK.characters.clampOffsetY(s.offsetY));
    setText($('#char-x-out'), $('#char-x').value);
    setText($('#char-y-out'), $('#char-y').value);
  }

  function renderDressUp() {
    renderThemes();
    renderCharGrid();
    renderScaleChips();
    syncSliders();
    renderPreview();
    const none = charSettings().type === 'none';
    $('#char-adjust').hidden = none;
  }

  function renderPreview() {
    const state = DESK.store.get();
    const d = DESK.salary.compute(new Date(), state);
    setText($('#preview-time'),
      d.phase === 'after' ? '끝났어요' : d.phase === 'weekend' ? '쉬는 날' : formatDuration(d.leftMinutes));
    setText($('#preview-amount'), formatWon(d.earned));
    applyCharacter(d.activity);
  }

  // ---- 상단 요약 ----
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
    renderInfoRow(dday + ' · 오늘 ' + pct + '% · 근무 ' + formatDuration(d.worked));
    setText($('#w-status'), d.status);

    applyCharacter(d.activity);
    if (current === 'theme') renderPreview();
  }

  /** 다음 휴가를 보조정보 한 줄 끝에 붙인다 (없으면 생략, 별도 행을 만들지 않는다) */
  function leaveNote() {
    const next = DESK.leave.next(new Date());
    if (!next) return '';
    const label = DESK.leave.TYPES[next.entry.type].label;
    return next.days === 0 ? '오늘 ' + label : '휴가 D-' + next.days;
  }

  function renderInfoRow(base) {
    const box = $('#w-info');
    const note = leaveNote();
    box.textContent = base;
    if (!note) return;
    box.appendChild(document.createTextNode(' · '));
    box.appendChild(el('span', 'info-leave', note));
  }

  // ---- 캘린더 하단 ----
  function renderCalendarFoot() {
    const now = new Date();
    const d = DESK.salary.compute(now, DESK.store.get());
    const sum = DESK.leave.summary(DESK.calendar.viewYear());
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    setText($('#cal-today'),
      now.getMonth() + 1 + '월 ' + now.getDate() + '일 ' + days[now.getDay()] + '요일');
    setText($('#cal-note'),
      (d.paydayDays === 0 ? '오늘이 월급일이에요' : '월급일까지 ' + d.paydayDays + '일') +
      ' · 남은 연차 ' + DESK.leave.fmt(sum.remaining) + '일');
    setText($('#cal-leave-detail'),
      '총 ' + DESK.leave.fmt(sum.total) + '일 · 사용 ' + DESK.leave.fmt(sum.used) +
      '일 · 남음 ' + DESK.leave.fmt(sum.remaining) + '일' +
      (sum.over ? ' — 사용 연차가 총 연차보다 많습니다' : ''));
  }

  // ---- 연차 등록 팝업 ----
  function openSheet(dateKey) {
    sheetDate = dateKey;
    const [y, m, d] = dateKey.split('-').map(Number);
    const entry = DESK.leave.get(dateKey);
    setText($('#leave-sheet-title'), m + '월 ' + d + '일');
    setText($('#leave-sheet-sub'),
      entry ? '현재 ' + DESK.leave.TYPES[entry.type].label + ' · 바꾸거나 삭제할 수 있어요' : '휴가 등록');
    $$('#leave-sheet .sheet-btn').forEach((b) => {
      b.classList.toggle('is-on', !!entry && entry.type === b.dataset.leave);
    });
    $('#leave-delete').hidden = !entry;
    $('#leave-sheet-error').hidden = true;
    $('#leave-scrim').hidden = false;
    $('#leave-sheet').hidden = false;
    const first = $('#leave-sheet .sheet-btn');
    if (first) first.focus();
  }

  function closeSheet() {
    sheetDate = null;
    $('#leave-scrim').hidden = true;
    $('#leave-sheet').hidden = true;
  }

  function afterLeaveChange() {
    DESK.calendar.repaint();
    renderCalendarFoot();
    renderSummary();
  }

  function pickLeave(type) {
    if (!sheetDate) return;
    const res = DESK.leave.set(sheetDate, type);
    if (!res.ok) {
      const err = $('#leave-sheet-error');
      err.textContent = '남은 연차가 부족해요. 현재 ' +
        DESK.leave.fmt(res.remaining) + '일 남아 있습니다.';
      err.hidden = false;
      return;
    }
    closeSheet();
    afterLeaveChange();
    toast(DESK.leave.TYPES[type].label + ' 등록했어요');
  }

  // ---- 꾸미기: 테마 ----
  function renderThemes() {
    const box = $('#theme-grid');
    const cur = DESK.store.get().theme;
    box.innerHTML = '';
    THEMES.forEach((t) => {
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
    const year = new Date().getFullYear();
    f.monthly.value = s.salary.monthly;
    f.workDays.value = s.salary.workDays;
    f.payday.value = s.salary.payday;
    f.start.value = s.work.start;
    f.end.value = s.work.end;
    f.lunchStart.value = s.work.lunchStart;
    f.lunchEnd.value = s.work.lunchEnd;
    setText($('#leave-year'), String(year));
    f.leaveTotal.value = DESK.leave.summary(year).total;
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
    });
    // 총 연차는 줄여도 기존 등록을 지우지 않는다. 초과하면 경고만.
    const sum = DESK.leave.setTotal(new Date().getFullYear(), Number(f.leaveTotal.value) || 0);
    DESK.calendar.repaint();
    renderCalendarFoot();
    renderSummary();
    toast(sum.over ? '현재 사용 연차가 총 연차보다 많습니다.' : '저장했어요');
    show('translator');
  }

  function resetAll() {
    if (!window.confirm('저장한 설정과 복붙 문구가 모두 사라집니다. 초기화할까요?')) return;
    DESK.store.reset();
    document.documentElement.dataset.theme = DESK.store.get().theme;
    DESK.clipboard.repaint();
    DESK.calendar.repaint();
    fillSettings();
    renderSummary();
    toast('초기화했어요');
    show('translator');
  }

  // ---- 업로드 ----
  function handleUpload(file) {
    const err = $('#char-error');
    err.hidden = true;
    if (!file) return;
    if (OK_TYPES.indexOf(file.type) === -1) {
      err.textContent = 'PNG, WebP, JPG 만 올릴 수 있어요.';
      err.hidden = false;
      return;
    }
    if (file.size > MAX_UPLOAD) {
      err.textContent = '5MB 이하 이미지만 올릴 수 있어요.';
      err.hidden = false;
      return;
    }
    DESK.db.add(file)
      .then((rec) => refreshCustoms().then(() => rec))
      .then((rec) => {
        selectCharacter('custom', rec.id);
        renderDressUp();
        toast('내 캐릭터를 추가했어요');
      })
      .catch(() => {
        err.textContent = '이미지를 저장하지 못했어요.';
        err.hidden = false;
      });
  }

  // ---- 시작 ----
  function boot() {
    DESK.store.load();
    document.documentElement.dataset.theme = DESK.store.get().theme;

    stage = DESK.characters.stage($('#w-char'));
    previewStage = DESK.characters.stage($('#preview-char'));

    // 기존 모듈 그대로 사용 (같은 id 를 위젯 마크업에 심어두었다)
    DESK.translator.init();
    DESK.clipboard.init();
    DESK.calendar.init({ onPickDate: openSheet });

    $$('[data-screen]').forEach((btn) => {
      btn.addEventListener('click', () => show(btn.dataset.screen));
    });
    $('#settings-form').addEventListener('submit', saveSettings);
    $('#reset-btn').addEventListener('click', resetAll);

    $('#char-upload').addEventListener('change', (e) => {
      handleUpload(e.target.files && e.target.files[0]);
      e.target.value = '';
    });
    ['x', 'y'].forEach((axis) => {
      $('#char-' + axis).addEventListener('input', (e) => {
        const v = axis === 'x'
          ? DESK.characters.clampOffset(e.target.value)
          : DESK.characters.clampOffsetY(e.target.value);
        DESK.store.update((s) => {
          s.characterSettings[axis === 'x' ? 'offsetX' : 'offsetY'] = v;
        });
        setText($('#char-' + axis + '-out'), String(v));
        renderSummary();
      });
    });
    $('#char-reset').addEventListener('click', () => {
      DESK.store.update((s) => {
        s.characterSettings.offsetX = 0;
        s.characterSettings.offsetY = 0;
        s.characterSettings.scale = 1;
      });
      renderDressUp();
      renderSummary();
    });

    $('#cal-leave-badge').addEventListener('click', () => {
      const box = $('#cal-leave-detail');
      box.hidden = !box.hidden;
    });

    $$('#leave-sheet .sheet-btn').forEach((b) => {
      b.addEventListener('click', () => pickLeave(b.dataset.leave));
    });
    $('#leave-delete').addEventListener('click', () => {
      if (!sheetDate) return;
      DESK.leave.remove(sheetDate);
      closeSheet();
      afterLeaveChange();
      toast('휴가를 지웠어요');
    });
    $('#leave-cancel').addEventListener('click', closeSheet);
    $('#leave-scrim').addEventListener('click', closeSheet);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSheet();
    });

    show('translator');
    renderSummary();
    renderCalendarFoot();

    // IndexedDB 는 못 써도 앱은 그대로 동작한다
    DESK.db.probe().then((ok) => {
      dbOk = ok;
      $('#char-upload-label').hidden = !ok;
      $('#char-db-note').hidden = ok;
      return refreshCustoms();
    }).then(() => {
      renderCharGrid();
      renderSummary();
    });

    clearInterval(timer);
    timer = setInterval(renderSummary, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window.DESK);
