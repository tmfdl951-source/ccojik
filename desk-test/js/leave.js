/* 연차 계산 — 연도별 총량과 등록 내역으로 사용/잔여를 계산한다. */
(function (DESK) {
  'use strict';

  const TYPES = {
    full: { label: '연차', short: '연차', days: 1 },
    am: { label: '오전반차', short: '오전', days: 0.5 },
    pm: { label: '오후반차', short: '오후', days: 0.5 },
  };
  const DEFAULT_TOTAL = 15;

  const pad = (n) => String(n).padStart(2, '0');

  /** Date -> 'YYYY-MM-DD' (로컬 기준) */
  function key(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }
  function yearOf(dateKey) {
    return Number(String(dateKey).slice(0, 4));
  }
  /** 0.5 단위를 보기 좋게 */
  function fmt(days) {
    const n = Math.round(days * 2) / 2;
    return Number.isInteger(n) ? String(n) : n.toFixed(1);
  }

  /**
   * 저장된 연도 버킷을 읽기만 한다. 없으면 null — 여기서 만들지 않는다.
   * 캘린더로 다음 해를 넘겨보는 것만으로 데이터가 생기면 안 된다.
   */
  function read(year) {
    const state = DESK.store.get();
    const b = state.leaveByYear && state.leaveByYear[String(year)];
    if (!b) return null;
    if (!Array.isArray(b.entries)) b.entries = [];
    if (typeof b.total !== 'number') b.total = DEFAULT_TOTAL;
    return b;
  }

  /** 쓰기 직전에만 부른다 — 없으면 기본 총량으로 만들고 저장한다. */
  function bucket(year) {
    const state = DESK.store.get();
    if (!state.leaveByYear) state.leaveByYear = {};
    const y = String(year);
    if (!state.leaveByYear[y]) {
      state.leaveByYear[y] = { total: DEFAULT_TOTAL, entries: [] };
      DESK.store.save();
    }
    const b = state.leaveByYear[y];
    if (!Array.isArray(b.entries)) b.entries = [];
    if (typeof b.total !== 'number') b.total = DEFAULT_TOTAL;
    return b;
  }

  function usedDays(entries, skipDate) {
    return entries.reduce((sum, e) => {
      if (skipDate && e.date === skipDate) return sum;
      const t = TYPES[e.type];
      return sum + (t ? t.days : 0);
    }, 0);
  }

  /** { total, used, remaining, over, unset }. 총 연차를 아직 안 넣은 해는 unset. */
  function summary(year) {
    const b = read(year);
    if (!b) return { total: null, used: 0, remaining: null, over: false, unset: true };
    const used = usedDays(b.entries);
    return {
      total: b.total,
      used,
      remaining: b.total - used,
      over: used > b.total,
      unset: false,
    };
  }

  function get(dateKey) {
    const b = read(yearOf(dateKey));
    if (!b) return null;
    return b.entries.find((e) => e.date === dateKey) || null;
  }

  /** 등록/변경. 남은 연차가 모자라면 { ok:false } */
  function set(dateKey, type) {
    if (!TYPES[type]) return { ok: false, reason: 'type' };
    const year = yearOf(dateKey);
    const b = bucket(year);
    // 같은 날짜의 기존 값은 빼고 계산한다 (변경은 중복 생성이 아니다)
    const usedOthers = usedDays(b.entries, dateKey);
    const remaining = b.total - usedOthers;
    if (TYPES[type].days > remaining) {
      return { ok: false, reason: 'short', remaining };
    }
    const existing = b.entries.find((e) => e.date === dateKey);
    if (existing) {
      existing.type = type;
    } else {
      b.entries.push({
        id: 'leave-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        date: dateKey,
        type,
      });
      b.entries.sort((a, c) => (a.date < c.date ? -1 : 1));
    }
    DESK.store.save();
    return { ok: true };
  }

  function remove(dateKey) {
    const b = read(yearOf(dateKey));
    if (!b) return;
    const before = b.entries.length;
    b.entries = b.entries.filter((e) => e.date !== dateKey);
    if (b.entries.length !== before) DESK.store.save();
  }

  function setTotal(year, total) {
    const b = bucket(year);
    b.total = Math.max(0, Math.round(total * 2) / 2);
    DESK.store.save();
    return summary(year);
  }

  /** 설정에서 총 연차를 비우면 그 해 데이터를 지운다 (미설정으로 되돌리기) */
  function clearTotal(year) {
    const state = DESK.store.get();
    const y = String(year);
    const b = state.leaveByYear && state.leaveByYear[y];
    // 등록해 둔 휴가가 있으면 지우지 않는다 — 총량만 기본값으로 돌린다
    if (!b) return;
    if (b.entries && b.entries.length) { b.total = DEFAULT_TOTAL; } else { delete state.leaveByYear[y]; }
    DESK.store.save();
  }

  /** 오늘 포함, 가장 가까운 앞으로의 휴가 (연도 경계를 넘어 다음 해까지 본다) */
  function next(from) {
    const today = from || new Date();
    const todayKey = key(today);
    const years = [today.getFullYear(), today.getFullYear() + 1];
    let found = null;
    years.forEach((y) => {
      const b = DESK.store.get().leaveByYear && DESK.store.get().leaveByYear[String(y)];
      if (!b || !Array.isArray(b.entries)) return;
      b.entries.forEach((e) => {
        if (e.date < todayKey) return;
        if (!found || e.date < found.date) found = e;
      });
    });
    if (!found) return null;
    const [yy, mm, dd] = found.date.split('-').map(Number);
    const target = new Date(yy, mm - 1, dd);
    const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const days = Math.round((target - base) / 86400000);
    return { entry: found, date: target, days, label: TYPES[found.type].label };
  }

  DESK.leave = {
    TYPES, DEFAULT_TOTAL, key, yearOf, fmt,
    read, bucket, summary, get, set, remove, setTotal, clearTotal, next,
  };
})(window.DESK);
