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

  // 캐릭터 상태 전환 기준. 출퇴근 시각은 저장된 설정에서 가져오므로 하드코딩하지 않는다.
  const OFFWORK_LEAD_MIN = 30;   // 퇴근 30분 전부터 offwork
  const PAYDAY_SOON_DAYS = 3;    // 월급 D-3 ~ D-1 은 payday

  // 하루 실근무 분 (점심 제외)
  function dailyWorkMinutes(work) {
    const start = toMinutes(work.start);
    const end = toMinutes(work.end);
    const span = end - start;
    if (span <= 0) return 0;
    const ls = toMinutes(work.lunchStart);
    const le = toMinutes(work.lunchEnd);
    const lunch = Math.max(0, Math.min(end, le) - Math.max(start, ls));
    return Math.max(0, span - lunch);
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
    const wage = Number(state.salary.monthly), days = Number(state.salary.workDays);
    const perMinute = daily > 0 && Number.isFinite(wage) && wage >= 0 && Number.isFinite(days) && days > 0 ? wage / (days * daily) : 0;

    const day = now.getDay();
    const weekend = day === 0 || day === 6;

    // 점심을 뺀 실제 근무 경과 분
    let worked = Math.min(Math.max(nowMin - start, 0), Math.max(0, end - start));
    if (le > ls) {
      // Only subtract the elapsed portion of lunch that overlaps THIS work shift.
      const lunchDone = Math.max(0, Math.min(nowMin, end, le) - Math.max(start, ls));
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
    const activity = getDefaultCharacterState({ nowMin, start, end, weekend, paydaySoon });

    let status = STATUS[phase];
    if (phase === 'work') {
      status = WORK_STATUS.find((row) => progress < row[0])[1];
    }

    return {
      phase, activity, status, earned, worked, progress,
      leftMinutes, perMinute, daily, paydayDays: pay.days,
    };
  }

  /**
   * 기본 캐릭터가 지금 어떤 모습이어야 하는지 — idle | working | payday | offwork.
   * 저장된 출퇴근 시각과 월급일만 본다. 우선순위대로 먼저 맞는 것을 쓴다.
   *
   * 쉬는 날에는 근무/퇴근 상태를 쓰지 않는다. 다만 월급일 카운트다운은 달력에
   * 달린 것이라 주말에도 그대로 보여준다.
   */
  function getDefaultCharacterState(t) {
    const { nowMin, start, end, weekend, paydaySoon } = t;

    if (weekend) return paydaySoon ? 'payday' : 'idle';
    if (nowMin >= end - OFFWORK_LEAD_MIN) return 'offwork';   // 퇴근 30분 전 ~ 퇴근 이후
    if (paydaySoon) return 'payday';                          // 월급 D-3 ~ D-1
    if (nowMin >= start) return 'working';                    // 근무시간
    return 'idle';                                            // 출근 전 등 그 밖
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

  DESK.salary = { init, refresh, render, compute, dailyWorkMinutes, paydayInfo, getDefaultCharacterState };
})(window.DESK);
