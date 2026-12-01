/* ThemePanel / SettingsPanel / 초기 설정 */
(function (DESK) {
  'use strict';

  const { $, $$, el, toast, toMinutes } = DESK.ui;

  const THEMES = [
    { key: 'lavender', name: 'Lavender', colors: ['#f7f3fb', '#efe7fa', '#8d77b5'] },
    { key: 'cream-pink', name: 'Cream Pink', colors: ['#fdf5f7', '#fdeaf1', '#bd7089'] },
    { key: 'mint', name: 'Mint', colors: ['#f1f8f5', '#eaf6f1', '#4f8f77'] },
    { key: 'butter', name: 'Butter Yellow', colors: ['#fdf9ee', '#fff4d9', '#a07f3c'] },
    { key: 'sky', name: 'Sky Blue', colors: ['#f2f7fc', '#e7f0fa', '#4f7da8'] },
    { key: 'mocha', name: 'Mocha Beige', colors: ['#f8f6f1', '#f0e9df', '#8a705a'] },
  ];

  const WIDGETS = [
    { key: 'salary', name: '월급 체감', card: '#w-salary' },
    { key: 'translator', name: '회사어 번역기', card: '#w-translator' },
    { key: 'clipboard', name: '복붙 보관함', card: '#w-clipboard' },
  ];

  // ---- 적용 ----
  function applyTheme() {
    document.documentElement.dataset.theme = DESK.store.get().theme;
  }

  function applySizes() {
    const sizes = DESK.store.get().sizes;
    WIDGETS.forEach((w) => {
      const card = $(w.card);
      if (card) card.dataset.size = sizes[w.key];
    });
  }

  function applyCharacter() {
    DESK.salary.refresh();
    DESK.translator.repaintChar();
    const ob = $('#ob-char');
    if (ob) ob.innerHTML = DESK.characters.draw(DESK.store.get().character, 'happy');
  }

  // ---- 꾸미기 패널 ----
  function paintThemeGrid() {
    const box = $('#theme-grid');
    const current = DESK.store.get().theme;
    box.innerHTML = '';
    THEMES.forEach((t) => {
      const b = el('button', 'theme-item');
      b.type = 'button';
      b.setAttribute('aria-pressed', t.key === current ? 'true' : 'false');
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
        applyTheme();
        paintThemeGrid();
      });
      box.appendChild(b);
    });
  }

  function paintCharGrid() {
    const box = $('#char-grid');
    const current = DESK.store.get().character;
    box.innerHTML = '';
    DESK.characters.LIST.forEach((c) => {
      const b = el('button', 'char-item');
      b.type = 'button';
      b.setAttribute('aria-pressed', c.key === current ? 'true' : 'false');
      b.setAttribute('aria-label', c.name);
      b.innerHTML = DESK.characters.draw(c.key, 'fine') + '<span class="char-name">' + c.name + '</span>';
      b.addEventListener('click', () => {
        DESK.store.update((s) => { s.character = c.key; });
        applyCharacter();
        paintCharGrid();
      });
      box.appendChild(b);
    });
  }

  function paintSizeRows() {
    const box = $('#size-rows');
    const sizes = DESK.store.get().sizes;
    box.innerHTML = '';
    WIDGETS.forEach((w) => {
      const row = el('div', 'size-row');
      row.appendChild(el('span', null, w.name));
      const opts = el('div', 'size-opts');
      ['S', 'M', 'L'].forEach((size) => {
        const b = el('button', 'size-opt', size);
        b.type = 'button';
        b.setAttribute('aria-pressed', sizes[w.key] === size ? 'true' : 'false');
        b.setAttribute('aria-label', w.name + ' ' + size + ' 크기');
        b.addEventListener('click', () => {
          DESK.store.update((s) => { s.sizes[w.key] = size; });
          applySizes();
          paintSizeRows();
        });
        opts.appendChild(b);
      });
      row.appendChild(opts);
      box.appendChild(row);
    });
  }

  // ---- 설정 패널 ----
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
  }

  function readForm(form) {
    return {
      monthly: Math.max(0, Number(form.monthly.value) || 0),
      workDays: Math.min(31, Math.max(1, Number(form.workDays.value) || 1)),
      payday: Math.min(31, Math.max(1, Number(form.payday.value) || 1)),
      start: form.start.value,
      end: form.end.value,
      lunchStart: form.lunchStart.value,
      lunchEnd: form.lunchEnd.value,
      leave: form.leave ? Math.max(0, Number(form.leave.value) || 0) : null,
    };
  }

  // 출근 < 퇴근, 점심 시작 <= 점심 종료
  function isValid(v) {
    if (!v.start || !v.end) return false;
    if (toMinutes(v.end) <= toMinutes(v.start)) return false;
    if (v.lunchStart && v.lunchEnd && toMinutes(v.lunchEnd) < toMinutes(v.lunchStart)) return false;
    return true;
  }

  function saveValues(v) {
    DESK.store.update((s) => {
      s.salary.monthly = v.monthly;
      s.salary.workDays = v.workDays;
      s.salary.payday = v.payday;
      s.work.start = v.start;
      s.work.end = v.end;
      s.work.lunchStart = v.lunchStart || '00:00';
      s.work.lunchEnd = v.lunchEnd || '00:00';
      if (v.leave !== null) s.leave = v.leave;
    });
  }

  // ---- 패널 열고 닫기 ----
  let openPanel = null;

  function closePanel() {
    if (openPanel) openPanel.hidden = true;
    openPanel = null;
    $('#scrim').hidden = true;
    $$('.nav-btn').forEach((b) => b.classList.toggle('is-on', b.dataset.nav === 'home'));
  }

  function showPanel(name) {
    closePanel();
    if (name === 'home') return;
    const panel = name === 'theme' ? $('#panel-theme') : $('#panel-settings');
    if (name === 'theme') {
      paintThemeGrid();
      paintCharGrid();
      paintSizeRows();
    } else {
      fillSettings();
    }
    panel.hidden = false;
    openPanel = panel;
    $('#scrim').hidden = false;
    $$('.nav-btn').forEach((b) => b.classList.toggle('is-on', b.dataset.nav === name));
    const focusable = panel.querySelector('button, input, select');
    if (focusable) focusable.focus();
  }

  // ---- 초기 설정 ----
  function showOnboarding() {
    const box = $('#onboarding');
    $('#ob-char').innerHTML = DESK.characters.draw(DESK.store.get().character, 'happy');
    box.hidden = false;
    const first = box.querySelector('input');
    if (first) first.focus();
  }

  function init(onSettingsChanged) {
    applyTheme();
    applySizes();

    $$('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => showPanel(btn.dataset.nav));
    });
    $$('[data-close-panel]').forEach((btn) => btn.addEventListener('click', closePanel));
    $('#scrim').addEventListener('click', closePanel);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closePanel();
    });

    $('#settings-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = readForm(e.target);
      if (!isValid(v)) {
        $('#settings-error').hidden = false;
        return;
      }
      $('#settings-error').hidden = true;
      saveValues(v);
      onSettingsChanged();
      closePanel();
      toast('저장했어요');
    });

    $('#reset-btn').addEventListener('click', () => { $('#confirm-reset').hidden = false; });
    $('#reset-cancel').addEventListener('click', () => { $('#confirm-reset').hidden = true; });
    $('#reset-confirm').addEventListener('click', () => {
      DESK.store.reset();
      $('#confirm-reset').hidden = true;
      closePanel();
      applyTheme();
      applySizes();
      onSettingsChanged();
      DESK.clipboard.repaint();
      showOnboarding();
      toast('초기화했어요');
    });

    $('#onboarding-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = readForm(e.target);
      if (!isValid(v)) {
        $('#ob-error').hidden = false;
        return;
      }
      $('#ob-error').hidden = true;
      saveValues(v);
      DESK.store.update((s) => { s.onboarded = true; });
      $('#onboarding').hidden = true;
      onSettingsChanged();
    });
  }

  DESK.panels = { init, showOnboarding, applyTheme, applySizes, applyCharacter, THEMES };
})(window.DESK);
