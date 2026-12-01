/* 앱 상태 + localStorage 저장 */
(function (DESK) {
  'use strict';

  const KEY = 'ccojik-desk-v1';

  const DEFAULTS = {
    onboarded: false,
    theme: 'lavender',
    sizes: { salary: 'L', translator: 'M', clipboard: 'M' },
    // taxMode 는 입력한 월급이 세전인지 세후인지를 기록한다 (금액 자체는 그대로 쓴다)
    salary: { monthly: 3000000, workDays: 21, payday: 25, taxMode: 'gross' },
    work: { start: '09:00', end: '18:00', lunchStart: '12:00', lunchEnd: '13:00' },
    leave: 13.5,
    translator: { relation: '상사', intent: '확인', tone: 'soft' },
    clipboardMonth: '',
    clipboard: [],
  };

  const SEED_CLIPS = [
    { text: '확인 부탁드립니다.', category: '보고', favorite: true },
    { text: '말씀주신 건 반영해서 다시 공유드리겠습니다.', category: '보고', favorite: false },
    { text: '내용 확인 후 회신드리겠습니다.', category: '메일', favorite: false },
    { text: '지금 자리 비웠습니다. 확인하고 바로 연락드릴게요.', category: '메신저', favorite: false },
    { text: '해당 일정은 참석이 어려울 것 같습니다.', category: '일정', favorite: false },
  ];

  function monthKey(date) {
    const d = date || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  function makeId() {
    return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function seedClipboard() {
    const now = Date.now();
    return SEED_CLIPS.map((item, i) => ({
      id: makeId(),
      text: item.text,
      category: item.category,
      favorite: item.favorite,
      useCount: 0,
      createdAt: now + i,
    }));
  }

  // 저장된 값이 일부만 있어도 기본값과 합쳐 쓴다
  function merge(saved) {
    const base = JSON.parse(JSON.stringify(DEFAULTS));
    if (!saved || typeof saved !== 'object') return base;
    return {
      ...base,
      ...saved,
      sizes: { ...base.sizes, ...(saved.sizes || {}) },
      salary: { ...base.salary, ...(saved.salary || {}) },
      work: { ...base.work, ...(saved.work || {}) },
      translator: { ...base.translator, ...(saved.translator || {}) },
      clipboard: Array.isArray(saved.clipboard) ? saved.clipboard : base.clipboard,
    };
  }

  let state = null;

  function load() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(KEY));
    } catch (err) {
      saved = null;
    }
    state = merge(saved);

    if (!saved) state.clipboard = seedClipboard();

    // 달이 바뀌면 사용 횟수를 리셋한다 ("이번 달 N회")
    const nowKey = monthKey();
    if (state.clipboardMonth !== nowKey) {
      state.clipboardMonth = nowKey;
      state.clipboard.forEach((item) => { item.useCount = 0; });
      if (saved) save();
    }
    return state;
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (err) {
      /* 용량 초과·프라이빗 모드 등: 저장만 건너뛴다 */
    }
  }

  function get() {
    return state || load();
  }

  function update(fn) {
    fn(get());
    save();
  }

  function reset() {
    try {
      localStorage.removeItem(KEY);
    } catch (err) { /* noop */ }
    state = merge(null);
    state.clipboard = seedClipboard();
    state.clipboardMonth = monthKey();
    return state;
  }

  DESK.store = { load, save, get, update, reset, makeId, monthKey, DEFAULTS };
})(window.DESK);
