/* D-Day — 콘서트, 생일 같은 내 일정. 지난 건 홈에서만 숨기고 데이터는 남긴다 (PART 30). */
(function (DESK) {
  'use strict';

  const MAX = 20;
  const TITLE_LEN = 20;

  // 작은 위젯이라 아이콘은 인라인 SVG 로 그린다 (이미지 요청 없음)
  const ICONS = {
    heart: { label: '하트', path: 'M8 13.5 2.8 8.6a3.2 3.2 0 1 1 4.5-4.5L8 4.8l.7-.7a3.2 3.2 0 1 1 4.5 4.5z' },
    star: { label: '별', path: 'M8 2.1l1.8 3.8 4.1.5-3 2.8.8 4.1L8 11.4l-3.7 1.9.8-4.1-3-2.8 4.1-.5z' },
    ticket: { label: '티켓', path: 'M2.2 5.2h11.6v2a1.4 1.4 0 0 0 0 2.8v2H2.2v-2a1.4 1.4 0 0 0 0-2.8z' },
    cake: { label: '케이크', path: 'M3 13.6h10V9.4a1.5 1.5 0 0 0-1.5-1.5h-7A1.5 1.5 0 0 0 3 9.4zM5.6 6.2V3.4M8 6.2V2.8M10.4 6.2V3.4' },
  };
  const ICON_KEYS = Object.keys(ICONS);

  const pad = (n) => String(n).padStart(2, '0');
  const key = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const list = () => DESK.store.get().ddays || [];

  function parse(dateKey) {
    const [y, m, d] = String(dateKey || '').split('-').map(Number);
    if (!Number.isInteger(y)||!Number.isInteger(m)||!Number.isInteger(d)||y<100||m<1||m>12||d<1||d>31) return null;
    const target=new Date(y,m-1,d);
    return target.getFullYear()===y&&target.getMonth()===m-1&&target.getDate()===d?target:null;
  }

  /** 오늘부터 며칠 남았는지 (오늘=0, 지난 날은 음수) */
  function daysLeft(dateKey, from) {
    const target = parse(dateKey);
    if (!target) return null;
    const now = from || new Date();
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((target - base) / 86400000);
  }

  function label(days) {
    if (days === 0) return 'D-DAY';
    return days > 0 ? 'D-' + days : 'D+' + Math.abs(days);
  }

  function add(title, dateKey, icon) {
    const all = list();
    if (all.length >= MAX || !parse(dateKey) || !String(title||'').trim()) return null;
    const item = {
      id: 'dd-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      title: String(title || '').slice(0, TITLE_LEN),
      date: dateKey,
      icon: ICONS[icon] ? icon : 'heart',
      showOnHome: true,
    };
    DESK.store.update((st) => { st.ddays.push(item); });
    return item;
  }

  function remove(id) {
    DESK.store.update((st) => { st.ddays = st.ddays.filter((d) => d.id !== id); });
  }

  function update(id, fn) {
    DESK.store.update((st) => {
      const item = st.ddays.find((d) => d.id === id);
      if (item) fn(item);
    });
  }

  /** 홈에 띄울 하나 — 가장 가까운 앞날. 지난 건 빼고 (PART 31) */
  function next(from) {
    let best = null;
    list().forEach((item) => {
      if (!item.showOnHome) return;
      const days = daysLeft(item.date, from);
      if (days == null || days < 0) return;
      if (!best || days < best.days) best = { item, days };
    });
    return best;
  }

  /** 그 날짜에 걸린 D-Day (캘린더 점 표시용) */
  function onDate(dateKey) {
    return list().filter((item) => item.date === dateKey);
  }

  /** 정렬된 전체 목록: 앞으로 올 것 먼저, 지난 건 뒤로 */
  function sorted(from) {
    return list()
      .map((item) => ({ item, days: daysLeft(item.date, from) }))
      .sort((a, b) => {
        const ap = a.days < 0 ? 1 : 0;
        const bp = b.days < 0 ? 1 : 0;
        if (ap !== bp) return ap - bp;
        return ap ? b.days - a.days : a.days - b.days;
      });
  }

  function iconSVG(name, cls) {
    const icon = ICONS[name] || ICONS.heart;
    const fill = name === 'cake' ? 'none' : 'currentColor';
    return '<svg class="' + (cls || 'dd-icon') + '" viewBox="0 0 16 16" aria-hidden="true" ' +
      'focusable="false" fill="' + fill + '" stroke="currentColor" stroke-width="' +
      (name === 'cake' ? '1.3' : '0') + '" stroke-linecap="round"><path d="' + icon.path + '"/></svg>';
  }

  DESK.dday = {
    MAX, TITLE_LEN, ICONS, ICON_KEYS,
    key, parse, daysLeft, label, list, add, remove, update, next, onDate, sorted, iconSVG,
  };
})(window.DESK);
