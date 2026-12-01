/* CalendarWidget — 월간 달력 + 남은 연차 */
(function (DESK) {
  'use strict';

  const { $, el, setText } = DESK.ui;
  const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

  let view = new Date();

  function paint() {
    const state = DESK.store.get();
    const today = new Date();
    const y = view.getFullYear();
    const m = view.getMonth();

    setText($('#cal-title'), y + '년 ' + (m + 1) + '월');
    setText($('#leave-value'), String(state.leave));

    const grid = $('#cal-grid');
    grid.innerHTML = '';

    DAY_NAMES.forEach((name) => grid.appendChild(el('div', 'cal-head', name)));

    const first = new Date(y, m, 1).getDay();
    const lastDate = new Date(y, m + 1, 0).getDate();
    const payday = Math.min(state.salary.payday, lastDate);

    for (let i = 0; i < first; i += 1) {
      grid.appendChild(el('div', 'cal-cell is-empty', ''));
    }
    for (let d = 1; d <= lastDate; d += 1) {
      const weekday = new Date(y, m, d).getDay();
      let cls = 'cal-cell';
      if (weekday === 0) cls += ' is-sun';
      if (weekday === 6) cls += ' is-sat';
      if (d === payday) cls += ' is-payday';
      const isToday =
        d === today.getDate() && m === today.getMonth() && y === today.getFullYear();
      if (isToday) cls += ' is-today';

      const cell = el('div', cls, String(d));
      if (isToday) cell.setAttribute('aria-current', 'date');
      if (d === payday) cell.title = '월급일';
      grid.appendChild(cell);
    }
  }

  function init() {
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

  DESK.calendar = { init, repaint: paint };
})(window.DESK);
