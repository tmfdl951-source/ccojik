/* SalaryWidget — 오늘 번 돈 / 진행률 / 캐릭터 상태 */
(function (DESK) {
  'use strict';

  const { $, setText, toMinutes, formatDuration, formatWon } = DESK.ui;

  const STATUS = {
    weekend: '오늘은 쉬는 날이에요',
    before: '출근 전, 아직은 평화롭습니다',
    lunch: '점심시간엔 월급이 잠깐 멈춰요',
    after: '오늘 몫은 다 벌었습니다',
  };
  const WORK_STATUS = [
    [0.25, '오늘도 열심히 버티는 중'],
    [0.5, '커피값은 벌었습니다'],
    [0.8, '조금만 더 버티면 됩니다'],
    [1.01, '퇴근이 슬슬 보이네요'],
  ];
  const BADGE = {
    weekend: '쉬는 날', before: '출근 전', work: '근무 중', lunch: '점심시간', after: '퇴근 후',
  };

  // 하루 실근무 분 (점심 제외)
  function dailyWorkMinutes(work) {
    const start = toMinutes(work.start);
    const end = toMinutes(work.end);
    const span = end - start;
    if (span <= 0) return 0;
    const ls = toMinutes(work.lunchStart);
    const le = toMinutes(work.lunchEnd);
    const lunch = Math.max(0, Math.min(end, le) - Math.max(start, ls));
    return Math.max(1, span - lunch);
  }

  function paydayInfo(now, payday) {
    const y = now.getFullYear();
    const m = now.getMonth();
    const today = now.getDate();
    const lastThis = new Date(y, m + 1, 0).getDate();
    let target = new Date(y, m, Math.min(payday, lastThis));
    if (today > target.getDate()) {
      const lastNext = new Date(y, m + 2, 0).getDate();
      target = new Date(y, m + 1, Math.min(payday, lastNext));
    }
    const a = new Date(y, m, today);
    const days = Math.round((target - a) / 86400000);
    return { days, date: target };
  }

  // 지금 시점의 상태·금액·진행률
  function compute(now, state) {
    const work = state.work;
    const start = toMinutes(work.start);
    const end = toMinutes(work.end);
    const ls = toMinutes(work.lunchStart);
    const le = toMinutes(work.lunchEnd);
    const nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;

    const daily = dailyWorkMinutes(work);
    const perMinute = daily > 0 ? state.salary.monthly / (state.salary.workDays * daily) : 0;

    const day = now.getDay();
    const weekend = day === 0 || day === 6;

    // 점심을 뺀 실제 근무 경과 분
    let worked = Math.min(Math.max(nowMin - start, 0), end - start);
    if (le > ls) {
      const lunchDone = Math.min(Math.max(nowMin - ls, 0), le - ls);
      worked = Math.max(0, worked - lunchDone);
    }
    worked = Math.min(worked, daily);

    let phase = 'work';
    if (weekend) phase = 'weekend';
    else if (nowMin < start) phase = 'before';
    else if (nowMin >= end) phase = 'after';
    else if (le > ls && nowMin >= ls && nowMin < le) phase = 'lunch';

    if (weekend) worked = 0;

    const progress = daily > 0 ? worked / daily : 0;
    const earned = perMinute * worked;
    const leftMinutes = Math.max(0, end - nowMin);

    let mood = 'fine';
    if (phase === 'weekend') mood = 'happy';
    else if (phase === 'after') mood = 'tired';
    else if (phase === 'before') mood = 'fine';
    else if (nowMin >= ls - 60 && nowMin < ls) mood = 'hungry';
    else if (nowMin >= le && nowMin < le + 180) mood = 'sleepy';
    else if (nowMin >= end - 60) mood = 'happy';

    let status = STATUS[phase];
    if (phase === 'work') {
      status = WORK_STATUS.find((row) => progress < row[0])[1];
    }

    return { phase, mood, status, earned, worked, progress, leftMinutes, perMinute, daily };
  }

  // ---- 렌더 ----
  let shown = 0;
  let rafId = 0;
  let timer = 0;

  function paintAmount(value, animate) {
    const node = $('#amount-value');
    if (!node) return;
    cancelAnimationFrame(rafId);
    if (!animate) {
      shown = value;
      setText(node, formatWon(value));
      return;
    }
    const from = shown;
    const diff = value - from;
    const t0 = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - t0) / 700);
      const eased = 1 - Math.pow(1 - p, 3);
      shown = from + diff * eased;
      setText(node, formatWon(shown));
      if (p < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  }

  let lastMood = null;

  function render(animate) {
    const state = DESK.store.get();
    const data = compute(new Date(), state);

    paintAmount(data.earned, animate);

    setText($('#amount-caption'),
      data.phase === 'weekend' ? '오늘은 쉬는 날' : '지금까지 번 돈');
    setText($('#salary-badge'), BADGE[data.phase]);
    setText($('#stat-left'),
      data.phase === 'after' || data.phase === 'weekend' ? '-' : formatDuration(data.leftMinutes));
    setText($('#stat-worked'), formatDuration(data.worked));
    setText($('#stat-progress'), Math.round(data.progress * 100) + '%');
    setText($('#status-line'), data.status);
    setText($('#label-start'), state.work.start);
    setText($('#label-end'), state.work.end);

    const pay = paydayInfo(new Date(), state.salary.payday);
    setText($('#stat-payday'), pay.days === 0 ? '오늘!' : 'D-' + pay.days);

    const pct = Math.round(data.progress * 100);
    const bar = $('#progress');
    $('#progress-fill').style.width = pct + '%';
    $('#progress-dot').style.left = pct + '%';
    if (bar) bar.setAttribute('aria-valuenow', String(pct));

    if (data.mood !== lastMood) {
      lastMood = data.mood;
      const box = $('#salary-char');
      if (box) box.innerHTML = DESK.characters.draw(state.character, data.mood);
    }
    return data;
  }

  function refresh() {
    lastMood = null; // 캐릭터도 다시 그린다 (테마/캐릭터 변경 대응)
    render(true);
  }

  function init() {
    shown = 0;
    render(true);
    clearInterval(timer);
    timer = setInterval(() => render(false), 1000);
  }

  DESK.salary = { init, refresh, render, compute, dailyWorkMinutes, paydayInfo };
})(window.DESK);
