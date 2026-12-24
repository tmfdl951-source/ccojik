/* CalendarWidget — 월간 달력 + 연차 등록/표시 */
(function (DESK) {
  'use strict';

  const { $, el, setText } = DESK.ui;
  const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

  let view = new Date();
  let onPickDate = null;

  function paint() {
    const state = DESK.store.get();
    const today = new Date();
    const y = view.getFullYear();
    const m = view.getMonth();

    setText($('#cal-title'), y + '년 ' + (m + 1) + '월');

    // 보고 있는 연도의 연차 현황
    const sum = DESK.leave.summary(y);
    const set$ = $('#leave-set');
    const unset$ = $('#leave-unset');
    if (set$ && unset$) { set$.hidden = sum.unset; unset$.hidden = !sum.unset; }
    if (!sum.unset) setText($('#leave-value'), DESK.leave.fmt(sum.remaining));
    const badge = $('#cal-leave-badge');
    if (badge) badge.classList.toggle('is-warn', sum.over);
    const foot = $('#cal-leave-foot');
    if (foot) {
      setText(foot, sum.unset
        ? y + '년 총 연차가 아직 없어요 · 설정에서 넣어주세요'
        : '사용 ' + DESK.leave.fmt(sum.used) + '일 / 총 ' + DESK.leave.fmt(sum.total) + '일');
      foot.classList.toggle('is-warn', sum.over);
    }

    const grid = $('#cal-grid');
    grid.innerHTML = '';
    DAY_NAMES.forEach((name,i) => grid.appendChild(el('div', 'cal-head'+(i===0?' is-sun':i===6?' is-sat':''), name)));

    const first = new Date(y, m, 1).getDay();
    const lastDate = new Date(y, m + 1, 0).getDate();
    const payday = Math.min(state.salary.payday, lastDate);
    grid.style.setProperty('--cal-weeks',String(Math.ceil((first+lastDate)/7)));
    $('#cal-holiday-note').hidden=DESK.holidays.isConfirmed(y);

    for (let i = 0; i < first; i += 1) {
      grid.appendChild(el('div', 'cal-cell is-empty', ''));
    }

    for (let d = 1; d <= lastDate; d += 1) {
      const date = new Date(y, m, d);
      const dateKey = DESK.leave.key(date);
      const weekday = date.getDay();
      const entry = DESK.leave.get(dateKey);

      const holidays=DESK.holidays.onDate(dateKey);
      const ddays = DESK.dday ? DESK.dday.onDate(dateKey) : [];

      let cls = 'cal-cell';
      if (weekday === 0) cls += ' is-sun';
      if (weekday === 6) cls += ' is-sat';
      if (holidays.some(h=>h.holiday)) cls += ' is-holiday';
      if (d === payday) cls += ' is-payday';
      // D-Day 는 작은 점만 — 연차 라벨을 밀어내지 않는다 (PART 32)
      if (ddays.length) cls += ' is-dday';
      if (entry) cls += ' leave-' + entry.type;
      const isToday =
        d === today.getDate() && m === today.getMonth() && y === today.getFullYear();
      if (isToday) cls += ' is-today';

      const cell = el('button', cls);
      cell.type = 'button';
      cell.dataset.date = dateKey;
      cell.appendChild(el('span', 'cal-num', String(d)));
      if (holidays.length) {
        const holiday=el('span','cal-holiday',holidays.map(h=>h.short).join(' · '));
        cell.appendChild(holiday);
        cell.title=holidays.map(h=>h.name).join(' / ');
      }
      if (entry) cell.appendChild(el('span', 'cal-leave', DESK.leave.TYPES[entry.type].short));
      if (isToday) cell.setAttribute('aria-current', 'date');

      const bits = [m + 1 + '월 ' + d + '일'];
      holidays.forEach(h=>bits.push(h.name));
      if (entry) bits.push(DESK.leave.TYPES[entry.type].label);
      if (d === payday) bits.push('월급일');
      ddays.forEach((item) => bits.push(item.title));
      cell.setAttribute('aria-label', bits.join(' '));

      cell.addEventListener('click', () => {
        if (onPickDate) onPickDate(dateKey);
      });
      grid.appendChild(cell);
    }
  }

  function init(options) {
    onPickDate = options && options.onPickDate ? options.onPickDate : null;
    paint();
    $('#cal-prev').addEventListener('click', () => {
      view = new Date(view.getFullYear(), view.getMonth() - 1, 1);
      paint();
    });
    $('#cal-next').addEventListener('click', () => {
      view = new Date(view.getFullYear(), view.getMonth() + 1, 1);
      paint();
    });
  }

  DESK.calendar = {
    init,
    repaint: paint,
    viewYear: () => view.getFullYear(),
  };
})(window.DESK);
