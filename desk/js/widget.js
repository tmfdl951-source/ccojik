/* 위젯 셸 — 화면 전환 + 상단 요약 + 꾸미기(최애·프레임·컬러·D-Day·장식) + 설정 + 연차.
   회사어·복붙·캘린더는 기존 모듈을 그대로 쓴다.
   꾸미기 결과는 홈 요약에서 바로 확인한다 — 별도 미리보기는 두지 않는다. */
(function (DESK) {
  'use strict';

  const { $, $$, el, setText, toast, toMinutes, formatDuration, formatWon } = DESK.ui;
  const FAV = DESK.favorites;

  const SCREENS = ['home','work','dday','memo','todo','timer','calc','shortcuts','lunch','translator', 'clip', 'calendar', 'theme', 'settings'];
  const TAX_LABEL = { gross: '세전', net: '세후' };
  const SCALES = [
    { label: '작게', value: 0.8 },
    { label: '보통', value: 1 },
    { label: '크게', value: 1.2 },
  ];
  const ROTATION_LABELS = { fixed: '고정', launch: '열 때마다', daily: '하루마다' };
  const QUOTE_LABELS = { first: '첫 번째', launch: '열 때마다', daily: '하루마다' };
  const QUALITY_LABELS = { fast: '빠르게', fine: '정밀하게' };
  const STRENGTH_LABELS = { soft: '약하게', normal: '기본', hard: '강하게' };
  const MAX_UPLOAD = 5 * 1024 * 1024;
  const OK_TYPES = ['image/png', 'image/webp', 'image/jpeg'];
  const BASE_SRC = 'assets/characters/web/2x/default-idle.webp';
  const THEMES = [
    { key: 'mono', name: 'Monochrome', colors: ['#f5f5f3', '#e5e5e3', '#62666a'] },
    { key: 'retro98', name: 'Retro 98', colors: ['#c9c8c4', '#f0efec', '#355678'] },
    { key: 'lavender', name: 'Lavender', colors: ['#f7f3fb', '#efe7fa', '#8d77b5'] },
    { key: 'cream-pink', name: 'Cream Pink', colors: ['#fdf5f7', '#fdeaf1', '#bd7089'] },
    { key: 'mint', name: 'Mint', colors: ['#f1f8f5', '#eaf6f1', '#4f8f77'] },
    { key: 'butter', name: 'Butter Yellow', colors: ['#fdf9ee', '#fff4d9', '#a07f3c'] },
    { key: 'sky', name: 'Sky Blue', colors: ['#f2f7fc', '#e7f0fa', '#4f7da8'] },
    { key: 'mocha', name: 'Mocha Beige', colors: ['#f8f6f1', '#f0e9df', '#8a705a'] },
  ];

  let current = 'home';
  let timer = 0;
  let home = null;                // 홈 요약 { el, stage }
  let dbOk = false;
  let dbReady = false;
  let images = [];                // IndexedDB 에 있는 이미지 목록
  const urls = new Map();         // imageId -> objectURL
  let sheetDate = null;
  let lastAccent = '';
  let ddIcon = 'heart';
  let swatches = [];
  let busy = false;               // 배경 제거 처리 중
  let cutAck = '';                // 이미 투명하다고 알려준 뒤 사용자가 한 번 더 누른 이미지

  // ---- 화면 전환 ----
  const collapsed = () => DESK.store.get().widgetMode === 'collapsed';

  /** 접기/펼치기. 상태는 저장해서 다음 실행에도 이어진다. */
  function applyFold() {
    const on = collapsed();
    $('#app').classList.toggle('is-collapsed', on);
    const btn = $('#fold-btn');
    setText(btn, on ? '펼치기' : '접기');
    btn.setAttribute('aria-label', on ? '위젯 펼치기' : '위젯 접기');
    btn.setAttribute('aria-expanded', on ? 'false' : 'true');
  }

  function toggleFold() {
    DESK.store.update((s) => {
      s.widgetMode = s.widgetMode === 'collapsed' ? 'full' : 'collapsed';
    });
    applyFold();
    renderSummary();
  }

  function show(name) {
    if (!SCREENS.includes(name)) return;
    current = name;
    $('#app').dataset.screen = name;
    $('#home-return').setAttribute('aria-current', name === 'home' ? 'page' : 'false');
    DESK.home.enter(name);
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
    if (name === 'dday') renderDDay();
    if (name === 'settings') fillSettings();
  }

  // ---- 공통: 지금 보여줄 최애와 이미지 ----
  const charSettings = () => DESK.store.get().characterSettings;
  const favSettings = () => DESK.store.get().favoriteSettings;
  const imageUrl = (id) => (id ? urls.get(id) || null : null);

  /** 꾸미기에서 편집 중인 최애 = 지금 화면에 보이는 최애 */
  function editing() {
    return charSettings().type === 'none' ? null : FAV.active();
  }

  function accentOf(fav) {
    return fav && fav.accentColor ? fav.accentColor : '';
  }

  /** 최애 컬러를 테마 색 위에 덮어쓴다 (PART 26, 37) */
  function applyAccent(fav) {
    const color = accentOf(fav);
    if (color === lastAccent) return;
    lastAccent = color;
    const root = document.documentElement;
    if (!color) {
      ['--accent', '--accent-soft', '--accent-ink', '--ring'].forEach((k) =>
        root.style.removeProperty(k));
      return;
    }
    const P = DESK.palette;
    root.style.setProperty('--accent', color);
    root.style.setProperty('--accent-ink', P.inkFor(color));
    root.style.setProperty('--accent-soft', P.softFor(color));
    root.style.setProperty('--ring', '0 0 0 3px ' + P.rgba(color, 0.3));
  }

  // ---- 상단 요약 (홈 + 미리보기 공용) ----
  function summaryData() {
    const state = DESK.store.get();
    const now = new Date();
    const d = DESK.salary.compute(now, state);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const fav = charSettings().type === 'none' ? null : FAV.active();

    let label = '퇴근까지';
    let time = formatDuration(d.leftMinutes);
    if (d.phase === 'weekend') { label = '오늘은'; time = '쉬는 날'; }
    else if (d.phase === 'before') {
      label = '출근까지';
      time = formatDuration(toMinutes(state.work.start) - nowMin);
    } else if (d.phase === 'after') { label = '오늘 근무'; time = '끝났어요'; }

    const pct = Math.round(d.progress * 100);
    const info = (d.paydayDays === 0 ? '월급일 오늘!' : '월급일 D-' + d.paydayDays) +
      ' · 오늘 ' + pct + '% · 근무 ' + formatDuration(d.worked);

    const quote = FAV.quoteOf(fav);
    const dd = DESK.dday.next(now);

    return {
      label, time, pct, info, fav, d,
      mini: miniText(d, state, nowMin),
      tax: '(' + (TAX_LABEL[state.salary.taxMode] || '세전') + ')',
      amount: formatWon(d.earned),
      start: state.work.start,
      end: state.work.end,
      leaveNote: leaveNote(now),
      status: quote || d.status,
      isQuote: !!quote,
      dday: dd,
      settings: charSettings(),
      decoration: favSettings().decoration,
      decorationLevel: favSettings().decorationLevel,
    };
  }

  /**
   * 접었을 때 말풍선 문구. 핵심은 늘 남은 시간이라
   * 기본 캐릭터가 payday 여도 문구는 바뀌지 않는다.
   */
  function miniText(d, state, nowMin) {
    if (d.phase === 'weekend') return { text: '오늘은 쉬는 날이에요', soon: false };
    if (d.phase === 'after') return { text: '퇴근했어요!', soon: false };
    if (d.phase === 'before') {
      return { text: '출근까지 ' + formatDuration(toMinutes(state.work.start) - nowMin), soon: false };
    }
    // 점심시간도 퇴근까지 남은 시간을 그대로 센다
    const left = Math.max(0, Math.round(d.leftMinutes));
    return { text: '퇴근까지 ' + formatDuration(left) + (left <= 10 ? '!' : ''), soon: left <= 30 };
  }

  /** 다음 휴가는 별도 행 없이 보조정보 끝에 붙인다 */
  function leaveNote(now) {
    const next = DESK.leave.next(now || new Date());
    if (!next) return '';
    const label = DESK.leave.TYPES[next.entry.type].label;
    return next.days === 0 ? '오늘 ' + label : '휴가 D-' + next.days;
  }

  /** 캐릭터 아래 작게 들어가는 최애 이름 */
  function nameFor(fav) {
    return fav && fav.showName && fav.name ? fav.name : '';
  }

  function renderInto(root, d) {
    const f = (key) => root.el.querySelector('[data-f="' + key + '"]');
    setText(f('label'), d.label);
    setText(f('time'), d.time);
    setText(f('tax'), d.tax);
    setText(f('amount'), d.amount);
    setText(f('start'), d.start);
    setText(f('end'), d.end);

    f('fill').style.width = d.pct + '%';
    f('dot').style.left = d.pct + '%';
    f('bar').setAttribute('aria-valuenow', String(d.pct));

    const info = f('info');
    info.textContent = d.info;
    if (d.leaveNote) {
      info.appendChild(document.createTextNode(' · '));
      info.appendChild(el('span', 'info-leave', d.leaveNote));
    }

    const status = f('status');
    setText(status, d.status);
    status.classList.toggle('is-quote', d.isQuote);
    // 한 줄을 넘기면 말줄임 — 전체 문구는 툴팁으로
    if (status.title !== d.status) status.title = d.status;

    const bubble = f('mini');
    setText(bubble, d.mini.text);
    bubble.classList.toggle('is-soon', d.mini.soon);
    bubble.hidden = !collapsed();

    const chip = f('dday');
    if (d.dday) {
      const next = DESK.dday.iconSVG(d.dday.item.icon) +
        '<b>' + escapeHTML(d.dday.item.title) + '</b> ' + DESK.dday.label(d.dday.days);
      if (chip.dataset.sig !== next) {
        chip.dataset.sig = next;
        chip.innerHTML = next;
        chip.title = d.dday.item.title + ' ' + DESK.dday.label(d.dday.days);
      }
      chip.hidden = false;
    } else {
      chip.hidden = true;
    }

    // 캐릭터: 없음 / 최애 이미지 / 기본 캐릭터
    const none = !d.fav;
    root.el.classList.toggle('no-char', none);
    const spec = none
      ? { type: 'none' }
      : DESK.characters.resolve(d.settings, d.d.activity, d.fav,
        FAV.activeImageId(d.fav), imageUrl(FAV.activeImageId(d.fav)));
    const safeSpec = (spec.type === 'none' && !none && dbReady)
      ? { type: 'default', activity: d.d.activity }   // 이미지가 사라졌으면 기본 그림으로
      : spec;

    const name = f('name');
    const nameText = nameFor(d.fav);
    setText(name, nameText);
    name.hidden = !nameText;

    root.stage.set(safeSpec);
    root.stage.transform(d.settings);
    DESK.frames.decorate(f('deco'), none ? 'none' : d.decoration, d.decorationLevel);
  }

  function escapeHTML(s) {
    return String(s).replace(/[&<>"]/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function renderSummary() {
    const d = summaryData();
    applyAccent(d.fav);
    renderInto(home, d);
    DESK.home.tick(d);
  }

  // ---- 캘린더 하단 ----
  function renderCalendarFoot() {
    const now = new Date();
    const d = DESK.salary.compute(now, DESK.store.get());
    const sum = DESK.leave.summary(DESK.calendar.viewYear());
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    setText($('#cal-today'),
      now.getMonth() + 1 + '월 ' + now.getDate() + '일 ' + days[now.getDay()] + '요일');
    const year = DESK.calendar.viewYear();
    setText($('#cal-note'),
      (d.paydayDays === 0 ? '오늘이 월급일이에요' : '월급일까지 ' + d.paydayDays + '일') +
      (sum.unset ? ' · 총 연차 미설정' : ' · 남은 연차 ' + DESK.leave.fmt(sum.remaining) + '일'));
    setText($('#cal-leave-detail'), sum.unset
      ? year + '년 총 연차를 아직 넣지 않았어요 — 설정에서 입력하면 그때 저장됩니다'
      : '총 ' + DESK.leave.fmt(sum.total) + '일 · 사용 ' + DESK.leave.fmt(sum.used) +
        '일 · 남음 ' + DESK.leave.fmt(sum.remaining) + '일' +
        (sum.over ? ' — 사용 연차가 총 연차보다 많습니다' : ''));
  }

  // ---- 연차 등록 팝업 ----
  function openSheet(dateKey) {
    sheetDate = dateKey;
    const [, m, d] = dateKey.split('-').map(Number);
    const entry = DESK.leave.get(dateKey);
    setText($('#leave-sheet-title'), m + '월 ' + d + '일');
    const holidayNames=DESK.holidays.onDate(dateKey).map(h=>h.name).join(' · ');
    setText($('#leave-sheet-sub'),
      [holidayNames,entry ? '현재 ' + DESK.leave.TYPES[entry.type].label + ' · 바꾸거나 삭제할 수 있어요' : '휴가 등록'].filter(Boolean).join(' · '));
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

  // ---- 꾸미기: 공통 칩 ----
  function chipGroup(box, items, isOn, onPick) {
    if (!box) return;
    box.innerHTML = '';
    items.forEach((item) => {
      const b = el('button', 'chip', item.label);
      b.type = 'button';
      b.setAttribute('aria-pressed', isOn(item) ? 'true' : 'false');
      b.addEventListener('click', () => onPick(item));
      box.appendChild(b);
    });
  }

  // ---- 꾸미기: 최애 목록 ----
  function renderFavGrid() {
    const box = $('#char-grid');
    if (!box) return;
    const list = FAV.list();
    const cs = charSettings();
    const activeId = cs.type === 'none' ? '' : (FAV.active() || {}).id;
    box.innerHTML = '';
    setText($('#fav-count'), list.length + ' / ' + FAV.MAX);

    // 없음
    const noneCell = el('div', 'char-cell');
    const noneBtn = el('button', 'char-pick');
    noneBtn.type = 'button';
    noneBtn.setAttribute('aria-pressed', cs.type === 'none' ? 'true' : 'false');
    noneBtn.setAttribute('aria-label', '캐릭터 없음');
    noneBtn.innerHTML = '<span class="char-none">없음</span>';
    if (cs.type === 'none') noneBtn.innerHTML += '<span class="char-check" aria-hidden="true">✓</span>';
    noneBtn.addEventListener('click', () => {
      DESK.store.update((s) => { s.characterSettings.type = 'none'; });
      renderDressUp();
      renderSummary();
    });
    noneCell.appendChild(noneBtn);
    noneCell.appendChild(el('span', 'char-cap', '없음'));
    box.appendChild(noneCell);

    list.forEach((fav, i) => {
      const wrap = el('div', 'char-cell');
      const b = el('button', 'char-pick');
      b.type = 'button';
      const on = cs.type !== 'none' && fav.id === activeId;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      const caption = fav.name || (FAV.isBase(fav) ? '꼬직 기본' : '최애 ' + i);
      b.setAttribute('aria-label', caption);
      const src = FAV.activeImageId(fav) ? urls.get(FAV.activeImageId(fav)) : BASE_SRC;
      b.innerHTML = src
        ? '<img class="char-thumb" alt="" src="' + src + '">'
        : '<span class="char-none">?</span>';
      if (on) b.innerHTML += '<span class="char-check" aria-hidden="true">✓</span>';
      b.addEventListener('click', () => {
        FAV.select(fav.id);
        renderDressUp();
        renderSummary();
      });
      wrap.appendChild(b);
      wrap.appendChild(el('span', 'char-cap', caption));

      if (!FAV.isBase(fav)) {
        const del = el('button', 'char-del');
        del.type = 'button';
        del.textContent = '×';
        del.setAttribute('aria-label', caption + ' 삭제');
        del.addEventListener('click', () => {
          FAV.remove(fav.id)
            .then(refreshImages)
            .then(() => { renderDressUp(); renderSummary(); toast('지웠어요'); })
            .catch(() => toast('지우지 못했어요'));
        });
        wrap.appendChild(del);
      }
      box.appendChild(wrap);
    });

    const full = list.length >= FAV.MAX;
    const label = $('#char-upload-label');
    if (label) {
      label.hidden = !dbOk;
      label.classList.toggle('is-off', full);
      setText(label.childNodes[0],
        full ? '  최애는 ' + FAV.MAX + '명까지  ' : '  + 접기 이미지 추가  ');
    }
  }

  // ---- 꾸미기: 현재 이미지 / 배경 제거 ----
  /** 이미지가 있는 최애에서만 보인다. 없으면 "+ 접기 이미지 추가" 만 남는다 */
  function renderImageTools() {
    const tools = $('#img-tools');
    if (!tools) return;
    const fav = editing();
    const has = !!(fav && fav.originalImageId);
    tools.hidden = !has;
    if (!has) return;

    const hasCut = !!FAV.cutImageId(fav);
    const onCut = hasCut && fav.activeVersion !== 'original';
    const edited = fav.activeVersion === 'edited' && !!fav.editedImageId;

    const url = imageUrl(FAV.activeImageId(fav));
    const pic = $('#img-now-pic');
    if (url && pic.getAttribute('src') !== url) pic.setAttribute('src', url);
    // 체크무늬는 배경을 지운 쪽을 볼 때만 — 투명한 자리가 어디인지 보이게
    $('#img-now').classList.toggle('is-cut', onCut);

    // 누끼가 아직 없으면 빈 탭 대신 버튼 하나만 (PART 9)
    const tabs = $('#ver-tabs');
    tabs.hidden = !hasCut;
    $$('.seg-btn', tabs).forEach((b) => {
      const on = (b.dataset.ver === 'cut') === onCut;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      setText(b, (b.dataset.ver === 'cut' ? '배경 제거' : '원본') + (on ? ' ✓' : ''));
      b.disabled = busy;
    });

    $('#cut-run').hidden = hasCut;
    $('#cut-run').disabled = busy;
    $('#cut-done-btns').hidden = !hasCut;
    $('#cut-edit').hidden = !hasCut;
    $('#cut-edit').disabled = busy;
    $('#cut-manual').hidden = false;
    setText($('#cut-manual'), hasCut ? '남은 배경 지우기' : '직접 지우기');
    $('#cut-manual').disabled = busy;
    $('#cut-again').disabled = busy;
    $('#cut-tip').hidden = !hasCut;
    $('#img-swap-label').classList.toggle('is-off', busy);  // 처리 중 교체 잠금
    $('#img-spin').hidden = !busy;
    tools.classList.toggle('is-busy', busy);
    setText($('#img-state'),
      edited ? '보정한 이미지 사용 중'
        : (onCut ? '배경 제거 이미지 사용 중' : '원본 사용 중'));
    renderCutOptions();
  }

  /** 처리 품질 / 강도 — 돌리기 전에 고른다 (PART 2, 4) */
  function renderCutOptions() {
    const s = favSettings();
    chipGroup($('#chips-engine'), DESK.cutout.ENGINE_KEYS.map(k=>({key:k,label:{auto:'자동 (캐릭터·사물)',person:'인물',color:'색상 기반'}[k]})),
      item=>item.key===(s.cutEngine||'auto'), item=>{DESK.store.update(st=>{st.favoriteSettings.cutEngine=item.key;});renderCutOptions();});
    chipGroup($('#chips-quality'),
      DESK.cutout.QUALITY_KEYS.map((k) => ({ key: k, label: QUALITY_LABELS[k] })),
      (item) => item.key === s.cutQuality,
      (item) => {
        DESK.store.update((st) => { st.favoriteSettings.cutQuality = item.key; });
        renderCutOptions();
      });
    chipGroup($('#chips-strength'),
      DESK.cutout.STRENGTH_KEYS.map((k) => ({ key: k, label: STRENGTH_LABELS[k] })),
      (item) => item.key === s.cutStrength,
      (item) => {
        DESK.store.update((st) => { st.favoriteSettings.cutStrength = item.key; });
        renderCutOptions();
      });
    $$('#chips-quality .chip, #chips-strength .chip, #chips-engine .chip').forEach((b) => { b.disabled = busy; });
  }

  function afterImageChange() {
    swatches = [];
    renderDressUp();
    renderSummary();
  }

  function cutNote(text) {
    const note = $('#cut-note');
    if (text) { note.textContent = text; note.hidden = false; }
    else note.hidden = true;
  }

  function runCut(again,automatic=false) {
    const fav = editing();
    if (!fav || busy || !fav.originalImageId) return;
    cutNote('');
    if (!dbOk || !DESK.cutout.supported()) {
      cutNote('이 브라우저에서는 배경 제거를 쓸 수 없어요.');
      return;
    }

    const favId = fav.id;
    const srcId = fav.originalImageId;
    busy = true;
    let usedMethod='auto';
    renderImageTools();

    DESK.db.get(srcId).then((rec) => {
      if (!rec || !rec.blob) throw new Error('원본을 찾지 못했어요');
      const s = favSettings();
      const opts = { quality: s.cutQuality, strength: s.cutStrength, engine:automatic?'auto':s.cutEngine||'auto',
        onProgress:message=>cutNote(message), onResult:method=>{usedMethod=method;} };
      if (again || cutAck === srcId) return DESK.cutout.run(rec.blob, opts);
      // 이미 투명한 이미지면 한 번 알려주고 멈춘다. 그래도 원하면 한 번 더
      return DESK.cutout.alphaRatio(rec.blob).then((ratio) => {
        if (ratio < (automatic?.02:DESK.cutout.ALPHA_HINT)) return DESK.cutout.run(rec.blob, opts);
        cutAck = srcId;
        return null;
      });
    }).then((blob) => {
      if (!blob) {
        busy = false;
        renderImageTools();
        cutNote('이미 투명 배경이 있는 이미지예요. 그래도 지우려면 한 번 더 눌러주세요.');
        return null;
      }
      return DESK.db.put(blob, { sourceImageId: srcId, name: '배경 제거' });
    }).then((rec) => {
      if (!rec) return null;
      return refreshImages().then(() => {
        busy = false;
        // 전에 손본 보정본은 새 누끼와 짝이 안 맞으므로 떼고 정리한다
        const stale = FAV.setProcessed(favId, rec.id);
        return Promise.all(stale.map((id) => DESK.db.remove(id).catch(() => null)))
          .then(refreshImages)
          .then(() => {
            afterImageChange();
            cutNote(usedMethod==='color'?'색상 기반으로 처리했어요. 결과를 확인하고 필요한 부분은 직접 보정하세요.':'배경 제거 완료 · 원본은 보존됩니다.');
            toast('배경 제거 완료');
          });
      });
    }).catch((err) => {
      busy = false;
      renderImageTools();
      cutNote((err && err.message ? err.message : '배경 제거 실패')+' 원본은 보존돼요. 다른 방식 또는 직접 지우기를 사용하세요.');
      toast('배경 제거에 실패했어요. 원본 이미지는 그대로 유지됩니다.');
    });
  }

  /** 탭을 누르면 그 버전이 바로 홈에도 쓰인다. 만들어 둔 이미지는 지우지 않는다. */
  function pickVersion(version) {
    const fav = editing();
    if (!fav || busy || !FAV.cutImageId(fav)) return;
    cutNote('');
    FAV.setVersion(fav.id, version);
    afterImageChange();
  }

  /** 부분 복구 — 원본과 지금 누끼본을 붓 편집기로 넘긴다 (PART 9~17) */
  function openRetouch(manual=false) {
    const fav = editing();
    if (!fav || busy) return;
    const cutId = FAV.cutImageId(fav);
    if ((!cutId && !manual) || !fav.originalImageId) return;
    cutNote('');
    const favId = fav.id;
    const srcId = fav.originalImageId;
    Promise.all([DESK.db.get(srcId), DESK.db.get(cutId || srcId)])
      .then((rows) => {
        if (!rows[0] || !rows[1]) throw new Error('이미지를 찾지 못했어요');
        return DESK.retouch.open(rows[0].blob, rows[1].blob, (blob) => {
          DESK.db.put(blob, { sourceImageId: srcId, name: '브러시 보정', type: 'edited' })
            .then((rec) => refreshImages().then(() => rec))
            .then((rec) => {
              const stale = FAV.setEdited(favId, rec.id);
              return Promise.all(stale.map((id) => DESK.db.remove(id).catch(() => null)))
                .then(refreshImages);
            })
            .then(() => { afterImageChange(); toast('보정한 이미지를 저장했어요'); })
            .catch(() => toast('보정본을 저장하지 못했어요'));
        }, { initialTool:manual?'erase':'restore' });
      })
      .catch(() => toast('브러시 편집을 열지 못했어요'));
  }

  /** 교체: 새 원본으로 처음부터 시작하고, 아무도 안 쓰게 된 옛 이미지는 정리한다 (PART 12) */
  function swapImage(file) {
    const fav = editing();
    const err = $('#char-error');
    err.hidden = true;
    if (!fav || busy) return;
    const bad = checkFile(file);
    if (bad) { err.textContent = bad; err.hidden = false; return; }

    DESK.db.add(file)
      .then((rec) => {
        const orphans = FAV.setOriginal(fav.id, rec.id);
        cutAck = '';
        return Promise.all(orphans.map((id) => DESK.db.remove(id).catch(() => null)));
      })
      .then(refreshImages)
      .then(() => { afterImageChange(); toast('이미지를 교체했어요'); runCut(false,true); })
      .catch(() => { err.textContent = '이미지를 저장하지 못했어요.'; err.hidden = false; });
  }

  function renderRotation() {
    const s = favSettings();
    chipGroup($('#chips-rotation'),
      FAV.ROTATION_MODES.map((k) => ({ key: k, label: ROTATION_LABELS[k] })),
      (item) => item.key === s.rotationMode,
      (item) => {
        DESK.store.update((st) => { st.favoriteSettings.rotationMode = item.key; });
        renderDressUp();
        renderSummary();
      });
    const note = $('#rotation-note');
    const many = FAV.list().length > 1;
    if (s.rotationMode === 'fixed' || !many) {
      note.hidden = true;
    } else {
      note.hidden = false;
      note.textContent = s.rotationMode === 'daily'
        ? '하루 동안은 같은 최애가 나와요. 목록에서 고르면 고정으로 바뀝니다.'
        : '창을 열 때마다 한 명을 골라요. 목록에서 고르면 고정으로 바뀝니다.';
    }
  }

  // ---- 꾸미기: 이름 / 한마디 ----
  function renderInfoSection() {
    const fav = editing();
    const name = $('#fav-name');
    const showName = $('#fav-showname');
    name.disabled = !fav;
    showName.disabled = !fav;
    name.value = fav ? fav.name : '';
    showName.checked = fav ? fav.showName !== false : false;

    const list = $('#quote-list');
    list.innerHTML = '';
    const quotes = fav ? fav.quotes : [];
    if (!quotes.length) {
      list.appendChild(el('li', 'quote-empty', '아직 한마디가 없어요. 없으면 꼬직 문구가 나와요.'));
    }
    quotes.forEach((text, i) => {
      const li = el('li', 'quote-item');
      li.appendChild(el('span', 'quote-text', text));
      const del = el('button', 'icon-btn quote-del', '×');
      del.type = 'button';
      del.setAttribute('aria-label', '한마디 삭제');
      del.addEventListener('click', () => {
        FAV.update(fav.id, (f) => { f.quotes.splice(i, 1); });
        renderInfoSection();
        renderSummary();
      });
      li.appendChild(del);
      list.appendChild(li);
    });
    $('#quote-input').disabled = !fav;
    $('#quote-add').disabled = !fav || quotes.length >= FAV.MAX_QUOTES;

    chipGroup($('#chips-quote'),
      FAV.QUOTE_MODES.map((k) => ({ key: k, label: QUOTE_LABELS[k] })),
      (item) => fav && item.key === fav.quoteMode,
      (item) => {
        if (!fav) return;
        FAV.update(fav.id, (f) => { f.quoteMode = item.key; });
        renderInfoSection();
        renderSummary();
      });
  }

  function addQuote() {
    const fav = editing();
    const input = $('#quote-input');
    const err = $('#quote-error');
    const text = input.value.trim();
    err.hidden = true;
    if (!fav) return;
    if (!text) { err.textContent = '문구를 입력해주세요.'; err.hidden = false; return; }
    if (fav.quotes.length >= FAV.MAX_QUOTES) {
      err.textContent = '한마디는 ' + FAV.MAX_QUOTES + '개까지 저장돼요.';
      err.hidden = false;
      return;
    }
    FAV.update(fav.id, (f) => { f.quotes.push(text.slice(0, FAV.QUOTE_LEN)); });
    input.value = '';
    renderInfoSection();
    renderSummary();
  }

  // ---- 꾸미기: 최애 컬러 ----
  function renderColor() {
    const fav = editing();
    const input = $('#fav-color');
    const out = $('#fav-color-out');
    input.disabled = !fav;
    $('#color-pick').disabled = !fav;
    $('#color-clear').disabled = !fav || !fav.accentColor;
    const color = fav && fav.accentColor ? fav.accentColor : '';
    input.value = color || getComputedStyle(document.documentElement)
      .getPropertyValue('--accent').trim() || '#8d77b5';
    setText(out, color || '테마 색');

    const box = $('#color-swatches');
    box.innerHTML = '';
    swatches.forEach((hex) => {
      const b = el('button', 'swatch');
      b.type = 'button';
      b.style.background = hex;
      b.title = hex;
      b.setAttribute('aria-label', hex + ' 컬러 쓰기');
      b.setAttribute('aria-pressed', color.toLowerCase() === hex.toLowerCase() ? 'true' : 'false');
      b.addEventListener('click', () => setAccent(hex));
      box.appendChild(b);
    });
  }

  function setAccent(hex) {
    const fav = editing();
    if (!fav) return;
    FAV.update(fav.id, (f) => { f.accentColor = hex; });
    renderColor();
    renderSummary();
  }

  function pickColors() {
    const fav = editing();
    const note = $('#color-note');
    note.hidden = true;
    if (!fav) return;
    const src = FAV.activeImageId(fav) ? urls.get(FAV.activeImageId(fav)) : BASE_SRC;
    if (!src) {
      note.textContent = '이미지를 찾을 수 없어요.';
      note.hidden = false;
      return;
    }
    $('#color-pick').disabled = true;
    DESK.palette.extractFromSrc(src).then((list) => {
      $('#color-pick').disabled = false;
      swatches = list;
      if (!list.length) {
        note.textContent = '이 이미지에서는 색을 찾지 못했어요. 아래에서 직접 골라주세요.';
        note.hidden = false;
      }
      renderColor();
    });
  }

  // ---- 꾸미기: D-Day ----
  function renderDDay() {
    const box = $('#dd-list');
    box.innerHTML = '';
    const rows = DESK.dday.sorted(new Date());
    if (!rows.length) {
      box.appendChild(el('li', 'quote-empty', '등록한 D-Day 가 없어요.'));
    }
    rows.forEach(({ item, days }) => {
      const li = el('li', 'dd-item');
      if (days < 0) li.classList.add('is-past');
      const icon = el('span', 'dd-ico');
      icon.innerHTML = DESK.dday.iconSVG(item.icon);
      li.appendChild(icon);
      const main = el('div', 'dd-main');
      main.appendChild(el('span', 'dd-title', item.title));
      main.appendChild(el('span', 'dd-date', item.date));
      li.appendChild(main);
      li.appendChild(el('span', 'dd-left', DESK.dday.label(days)));

      const toggle = el('button', 'icon-btn dd-eye', item.showOnHome ? '●' : '○');
      toggle.type = 'button';
      toggle.title = item.showOnHome ? '홈에 표시 중' : '홈에서 숨김';
      toggle.setAttribute('aria-label', item.title + (item.showOnHome ? ' 홈에서 숨기기' : ' 홈에 표시'));
      toggle.addEventListener('click', () => {
        DESK.dday.update(item.id, (d) => { d.showOnHome = !d.showOnHome; });
        renderDDay();
        renderSummary();
      });
      li.appendChild(toggle);

      const del = el('button', 'icon-btn dd-del', '×');
      del.type = 'button';
      del.setAttribute('aria-label', item.title + ' 삭제');
      del.addEventListener('click', () => {
        DESK.dday.remove(item.id);
        renderDDay();
        DESK.calendar.repaint();
        renderSummary();
      });
      li.appendChild(del);
      box.appendChild(li);
    });

    chipGroup($('#chips-ddicon'),
      DESK.dday.ICON_KEYS.map((k) => ({ key: k, label: DESK.dday.ICONS[k].label })),
      (item) => item.key === ddIcon,
      (item) => { ddIcon = item.key; renderDDay(); });
  }

  function addDDay(e) {
    e.preventDefault();
    const title = $('#dd-title').value.trim();
    const date = $('#dd-date').value;
    const err = $('#dd-error');
    err.hidden = true;
    if (!title || !date) {
      err.textContent = '이름과 날짜를 모두 입력해주세요.';
      err.hidden = false;
      return;
    }
    if (!DESK.dday.add(title, date, ddIcon)) {
      err.textContent = 'D-Day 는 ' + DESK.dday.MAX + '개까지 저장돼요.';
      err.hidden = false;
      return;
    }
    $('#dd-title').value = '';
    $('#dd-date').value = '';
    renderDDay();
    DESK.calendar.repaint();
    renderSummary();
    toast('D-Day 를 추가했어요');
  }

  // ---- 꾸미기: 장식 ----
  function renderDecor() {
    const s = favSettings();
    chipGroup($('#chips-decor'),
      [{ key: 'none', label: '없음' }].concat(
        DESK.frames.DECOR_KEYS.map((k) => ({ key: k, label: DESK.frames.DECOR[k].label }))),
      (item) => item.key === s.decoration,
      (item) => {
        DESK.store.update((st) => { st.favoriteSettings.decoration = item.key; });
        renderDecor();
        renderSummary();
      });
    chipGroup($('#chips-decor-level'),
      Object.keys(DESK.frames.LEVELS).map((k) => ({ key: k, label: DESK.frames.LEVEL_LABELS[k] })),
      (item) => item.key === s.decorationLevel,
      (item) => {
        DESK.store.update((st) => { st.favoriteSettings.decorationLevel = item.key; });
        renderDecor();
        renderSummary();
      });
  }

  // ---- 꾸미기: 테마 / 크기 ----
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
        renderSummary();
      });
      box.appendChild(b);
    });
  }

  function renderScaleChips() {
    const cur = DESK.characters.clampScale(charSettings().scale);
    chipGroup($('#chips-scale'), SCALES,
      (item) => Math.abs(cur - item.value) < 0.01,
      (item) => {
        DESK.store.update((s) => { s.characterSettings.scale = item.value; });
        renderScaleChips();
        renderSummary();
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
    renderFavGrid();
    renderImageTools();
    renderRotation();
    renderInfoSection();
    renderColor();
    renderDDay();
    renderDecor();
    renderThemes();
    renderScaleChips();
    syncSliders();
    $('#char-adjust').classList.toggle('is-off', charSettings().type === 'none');
  }

  async function resetDressUp() {
    if (busy || DESK.home.isBusy()) { toast('이미지 편집이 끝난 뒤 다시 시도해주세요'); return; }
    if (!window.confirm('처음 배포된 기본 테마로 돌아갈까요? 아이콘, 배경, 배치, 독, 사진, 글꼴이 복원됩니다. 메모, 할 일, 급여 등 업무 데이터와 등록한 최애는 유지됩니다.')) return;
    if (!DESK.store.restoreAppearance()) { toast('저장하지 못했어요. 저장 공간을 확인해주세요'); return; }
    window.CCOJIK_FONTS?.reset();
    document.documentElement.dataset.theme = DESK.store.get().theme;
    lastAccent = 'x';
    swatches = [];
    cutAck = null;
    await DESK.home.refreshAppearance();
    renderDressUp();
    renderSummary();
    show('home');
    toast('처음 꾸미기로 복원했어요');
  }

  // ---- 처음 쓰는 사람 초기 설정 ----
  /** 설정 화면과 같은 값을 쓰되, 화면을 덮는 한 장으로만 받는다 */
  function renderOnbTax() {
    const cur = DESK.store.get().salary.taxMode || 'gross';
    chipGroup($('#onb-tax'),
      ['gross', 'net'].map((k) => ({ key: k, label: TAX_LABEL[k] })),
      (item) => item.key === cur,
      (item) => {
        DESK.store.update((st) => { st.salary.taxMode = item.key; });
        renderOnbTax();
      });
  }

  function openOnboarding() {
    const s = DESK.store.get();
    const f = $('#onb-form');
    f.start.value = s.work.start;
    f.end.value = s.work.end;
    f.monthly.value = s.salary.monthly;
    f.workDays.value = s.salary.workDays;
    f.payday.value = s.salary.payday;
    f.leaveTotal.value = '';
    renderOnbTax();
    $('#onb').hidden = false;
    $('#onb-error').hidden = true;
  }

  function finishOnboarding(e) {
    e.preventDefault();
    const f = e.target;
    const start = f.start.value;
    const end = f.end.value;
    if (!start || !end || toMinutes(end) <= toMinutes(start)) {
      $('#onb-error').hidden = false;
      return;
    }
    DESK.store.update((s) => {
      s.salary.monthly = Math.max(0, Number(f.monthly.value) || 0);
      s.salary.workDays = Math.min(31, Math.max(1, Number(f.workDays.value) || 1));
      s.salary.payday = Math.min(31, Math.max(1, Number(f.payday.value) || 1));
      s.work.start = start;
      s.work.end = end;
      s.onboarded = true;
    });
    // 빈칸이면 연차 데이터를 만들지 않는다 (설정 화면과 같은 규칙)
    const raw = String(f.leaveTotal.value).trim();
    if (raw !== '') DESK.leave.setTotal(new Date().getFullYear(), Number(raw) || 0);

    $('#onb').hidden = true;
    fillSettings();
    DESK.calendar.repaint();
    renderCalendarFoot();
    renderSummary();
    toast('준비됐어요');
  }

  // ---- 설치 · 공유 ----
  function renderInstall() {
    const btn = $('#install-btn');
    const note = $('#install-note');
    const can = DESK.pwa.canInstall();
    // 설치할 수 없는 브라우저에서는 비활성 버튼을 남기지 않고 아예 숨긴다
    btn.hidden = !can;
    setText(note, DESK.pwa.standalone()
      ? '이미 앱으로 실행 중이에요.'
      : (can
        ? '설치하면 주소창 없는 독립 창으로 열려요.'
        : '이 브라우저에서는 주소창 메뉴의 "앱으로 설치"를 눌러주세요.'));
  }

  function clickInstall() {
    DESK.pwa.install().then((ok) => {
      renderInstall();
      if (!ok) toast('설치를 취소했어요');
    });
  }

  function clickShare() {
    DESK.pwa.share().then((how) => {
      if (how === 'copied') toast('링크를 복사했어요');
      else if (how === 'failed') toast('링크 복사에 실패했어요');
    });
  }

  // ---- 설정 ----
  function renderTaxChips() {
    const cur = DESK.store.get().salary.taxMode || 'gross';
    chipGroup($('#chips-tax'),
      ['gross', 'net'].map((k) => ({ key: k, label: TAX_LABEL[k] })),
      (item) => item.key === cur,
      (item) => {
        DESK.store.update((s) => { s.salary.taxMode = item.key; });
        renderTaxChips();
        renderSummary();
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
    const leaveSum = DESK.leave.summary(year);
    f.leaveTotal.value = leaveSum.unset ? '' : leaveSum.total;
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
    if (!start || !end || toMinutes(end) <= toMinutes(start) ||
        ((!!ls !== !!le) || (ls && le && (toMinutes(le) < toMinutes(ls) ||
          Math.min(toMinutes(end),toMinutes(le))-Math.max(toMinutes(start),toMinutes(ls)) >= toMinutes(end)-toMinutes(start))))) {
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
    // 빈칸이면 그 해 연차 데이터를 만들지 않는다 (미설정 유지)
    const year = new Date().getFullYear();
    const raw = String(f.leaveTotal.value).trim();
    if (raw === '') DESK.leave.clearTotal(year);
    else DESK.leave.setTotal(year, Number(raw) || 0);
    const sum = DESK.leave.summary(year);
    DESK.calendar.repaint();
    renderCalendarFoot();
    renderSummary();
    toast(sum.over ? '현재 사용 연차가 총 연차보다 많습니다.' : '저장했어요');
    show('calendar');
  }

  function resetAll() {
    if (!window.confirm('급여 설정, 메모, 할 일, 일정, 복붙 문구, 올린 이미지 등 모든 사용자 데이터가 삭제됩니다. 전체 초기화할까요?')) return;
    if (busy) { toast('배경을 제거하는 중이에요'); return; }
    // 올린 이미지(원본/누끼/보정본)를 먼저 비우고 설정을 지운다.
    // 순서가 반대면 어떤 이미지가 쓰이던 것인지 알 수 없어 고아 blob 이 남는다.
    const wipe = dbOk ? DESK.db.clear().catch(() => null) : Promise.resolve(0);
    wipe.then((removed) => {
      DESK.store.reset();
      window.CCOJIK_FONTS?.reset();
      return refreshImages().then(() => removed);
    }).then((removed) => {
      document.documentElement.dataset.theme = DESK.store.get().theme;
      lastAccent = 'x';
      swatches = [];
      cutAck = null;
      DESK.clipboard.repaint();
      DESK.calendar.repaint();
      fillSettings();
      renderSummary();
      toast(removed === null ? '초기화했어요 (이미지는 지우지 못했어요)' : '초기화했어요');
      DESK.home.reset();
      show('home');
      applyFold();
      openOnboarding();
    });
  }

  // ---- 이미지 (IndexedDB) ----
  function refreshImages() {
    if (!dbOk) { images = []; return Promise.resolve(); }
    return DESK.db.list().then((rows) => {
      images = rows;
      const alive = new Set(rows.map((r) => r.id));
      urls.forEach((url, id) => {
        if (!alive.has(id)) { URL.revokeObjectURL(url); urls.delete(id); }
      });
      rows.forEach((r) => {
        if (!urls.has(r.id)) urls.set(r.id, URL.createObjectURL(r.blob));
      });
      FAV.importImages(rows);   // 옛 버전 업로드본을 최애로 옮긴다 (한 번만)
    }).catch(() => { images = []; });
  }

  function checkFile(file) {
    if (!file) return '파일을 고르지 못했어요.';
    if (OK_TYPES.indexOf(file.type) === -1) return 'PNG, WebP, JPG 만 올릴 수 있어요.';
    if (file.size > MAX_UPLOAD) return '5MB 이하 이미지만 올릴 수 있어요.';
    return '';
  }

  function handleUpload(file) {
    const err = $('#char-error');
    err.hidden = true;
    if (!file) return;
    if (busy) { toast('이미지 처리가 끝난 뒤 추가해 주세요'); return; }
    if (FAV.list().length >= FAV.MAX) {
      err.textContent = '최애는 ' + FAV.MAX + '명까지 저장돼요.';
      err.hidden = false;
      return;
    }
    const bad = checkFile(file);
    if (bad) { err.textContent = bad; err.hidden = false; return; }
    DESK.db.add(file)
      .then((rec) => refreshImages().then(() => rec))
      .then((rec) => {
        if (!FAV.list().some((f) => f.originalImageId === rec.id)) FAV.add(rec.id);
        else FAV.select((FAV.list().find((f) => f.originalImageId === rec.id) || {}).id);
        swatches = [];
        renderDressUp();
        renderSummary();
        toast('최애를 추가했어요');
        runCut(false,true);
      })
      .catch(() => {
        err.textContent = '이미지를 저장하지 못했어요.';
        err.hidden = false;
      });
  }

  // ---- 시작 ----
  function makeRoot(node) {
    const box = node.querySelector('[data-f="char"]');
    const stage = DESK.characters.stage(box);
    stage.box = box;
    return { el: node, stage };
  }

  function boot() {
    DESK.store.load();
    document.documentElement.dataset.theme = DESK.store.get().theme;

    home = makeRoot($('#summary'));

    DESK.translator.init();
    DESK.clipboard.init();
    DESK.calendar.init({ onPickDate: openSheet });

    $$('[data-screen]').forEach((btn) => {
      btn.addEventListener('click', () => show(btn.dataset.screen));
    });
    const help = $('#help-dialog');
    const helpButton = $('#help-btn');
    helpButton.addEventListener('click', () => {
      if (collapsed() || help.open) return;
      const bounds = $('#app').getBoundingClientRect();
      help.style.setProperty('--help-width', Math.min(350, bounds.width - 24) + 'px');
      help.style.setProperty('--help-height', Math.min(560, bounds.height - 28) + 'px');
      help.showModal();
      helpButton.setAttribute('aria-expanded', 'true');
      $('#help-content').scrollTop = 0;
    });
    $('#help-close').addEventListener('click', () => help.close());
    help.addEventListener('close', () => {
      helpButton.setAttribute('aria-expanded', 'false');
      helpButton.focus({ preventScroll: true });
    });
    $('#fold-btn').addEventListener('click', toggleFold);
    $('#settings-form').addEventListener('submit', saveSettings);
    $('#onb-form').addEventListener('submit', finishOnboarding);
    $('#install-btn').addEventListener('click', clickInstall);
    $('#share-btn').addEventListener('click', clickShare);
    $('#reset-btn').addEventListener('click', resetAll);
    for (const id of ['dressup-reset','home-appearance-reset','settings-appearance-reset']) $('#'+id).addEventListener('click', resetDressUp);

    $('#char-upload').addEventListener('change', (e) => {
      handleUpload(e.target.files && e.target.files[0]);
      e.target.value = '';
    });
    $('#cut-run').addEventListener('click', () => runCut(false));
    $('#cut-again').addEventListener('click', () => runCut(true));
    $('#cut-edit').addEventListener('click', () => openRetouch(false));
    $('#cut-manual').addEventListener('click', () => openRetouch(true));
    $$('#ver-tabs .seg-btn').forEach((b) => {
      b.addEventListener('click', () => pickVersion(b.dataset.ver));
    });
    $('#img-swap').addEventListener('change', (e) => {
      swapImage(e.target.files && e.target.files[0]);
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
      renderScaleChips();
      syncSliders();
      renderSummary();
    });

    $('#fav-name').addEventListener('input', (e) => {
      const fav = editing();
      if (!fav) return;
      const v = e.target.value.slice(0, FAV.NAME_LEN);
      FAV.update(fav.id, (f) => { f.name = v; });
      renderFavGrid();
      renderSummary();
    });
    $('#fav-showname').addEventListener('change', (e) => {
      const fav = editing();
      if (!fav) return;
      FAV.update(fav.id, (f) => { f.showName = e.target.checked; });
      renderSummary();
    });
    $('#quote-add').addEventListener('click', addQuote);
    $('#quote-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); addQuote(); }
    });
    $('#color-pick').addEventListener('click', pickColors);
    $('#fav-color').addEventListener('input', (e) => setAccent(e.target.value));
    $('#color-clear').addEventListener('click', () => {
      const fav = editing();
      if (!fav) return;
      FAV.update(fav.id, (f) => { f.accentColor = ''; });
      renderColor();
      renderSummary();
    });
    $('#dd-form').addEventListener('submit', addDDay);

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

    DESK.home.init(show);
    show('home');
    applyFold();
    renderSummary();
    renderCalendarFoot();

    DESK.pwa.init({
      onChange: renderInstall,
      onInstalled: () => toast('꼬직 DESK가 설치됐어요'),
    });
    renderInstall();
    if (!DESK.store.get().onboarded) openOnboarding();

    DESK.db.probe().then((ok) => {
      dbOk = ok;
      $('#char-db-note').hidden = ok;
      return refreshImages();
    }).then(() => {
      dbReady = true;
      renderFavGrid();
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
