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

  // 캐릭터 상태 전환 기준 (분). 시각은 저장된 설정에서 가져오므로 하드코딩하지 않는다.
  const COMMUTE_LEAD_MIN = 30;   // 출근 30분 전부터 commute
  const HUNGRY_LEAD_MIN = 60;    // 점심 1시간 전부터 hungry
  const SLEEPY_SPAN_MIN = 150;   // 점심 종료 후 2시간 30분 sleepy
  const OFFWORK_SOON_MIN = 60;   // 퇴근 1시간 전부터 offwork_soon
  const PAYDAY_SOON_DAYS = 3;    // 월급 D-3 ~ D-1 은 payday_before 캐릭터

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

    const pay = paydayInfo(now, state.salary.payday);
    const paydaySoon = pay.days >= 1 && pay.days <= PAYDAY_SOON_DAYS;
    const activity = pickActivity({ nowMin, start, end, ls, le, weekend, paydaySoon });

    let status = STATUS[phase];
    if (phase === 'work') {
      status = WORK_STATUS.find((row) => progress < row[0])[1];
    }

    return {
      phase, activity, status, earned, worked, progress,
      leftMinutes, perMinute, daily, paydayDays: pay.days,
    };
  }

  /** 저장된 출퇴근/점심 시각 기준 상대 계산. 우선순위대로 먼저 맞는 것을 쓴다. */
  function pickActivity(t) {
    const { nowMin, start, end, ls, le, weekend, paydaySoon } = t;
    const hasLunch = le > ls;

    if (weekend) return 'day_off';                                   // 휴무일 최우선
    if (nowMin >= end) return 'overtime';                            // 퇴근 이후
    if (nowMin >= end - OFFWORK_SOON_MIN) return 'offwork_soon';     // 퇴근 1시간 전 ~ 퇴근
    if (hasLunch && nowMin >= ls - HUNGRY_LEAD_MIN && nowMin < le) return 'hungry';
    if (hasLunch && nowMin >= le && nowMin < le + SLEEPY_SPAN_MIN) return 'sleepy';
    if (nowMin >= start - COMMUTE_LEAD_MIN && nowMin < start) return 'commute';
    if (nowMin < start) return 'before_work';

    // 평범한 근무 시간대. 월급날이 코앞이면 초라한 버전으로 바뀐다.
    if (paydaySoon) return 'payday_before';
    // 점심 전은 working, 오후는 working2 로 번갈아 보이게
    return hasLunch && nowMin >= le ? 'working2' : 'working';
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

  let charStage = null;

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

    setText($('#stat-payday'), data.paydayDays === 0 ? '오늘!' : 'D-' + data.paydayDays);

    const pct = Math.round(data.progress * 100);
    const bar = $('#progress');
    $('#progress-fill').style.width = pct + '%';
    $('#progress-dot').style.left = pct + '%';
    if (bar) bar.setAttribute('aria-valuenow', String(pct));

    // 같은 상태면 stage 가 알아서 무시한다 (불필요한 교체 없음)
    if (charStage) charStage.set(data.activity);
    return data;
  }

  function refresh() {
    render(true);
  }

  function init() {
    shown = 0;
    const box = $('#salary-char');
    if (box) charStage = DESK.characters.stage(box);
    render(true);
    clearInterval(timer);
    timer = setInterval(() => render(false), 1000);
  }

  DESK.salary = { init, refresh, render, compute, dailyWorkMinutes, paydayInfo, pickActivity };
})(window.DESK);
