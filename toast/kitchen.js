/* ============================================================
   꼬직 · 토스트 알바 — 가게 규칙
   ============================================================
   여기에는 three.js 가 한 줄도 없다. 들고 다니는 것, 굽는 것,
   쌓는 것, 손님, 점수까지 전부 숫자와 객체로만 다룬다.
   그래야 브라우저 없이 node 로 검사할 수 있다.

   그림은 world.js, 화면은 hud.js, 입력과 조준은 game.js 가 맡고
   이 파일은 "무엇을 눌렀나"만 받아서 "무슨 일이 났나"를 돌려준다.
   ============================================================ */
import { CONFIG, STATIONS, ING, ORDERS, GUEST_SPOTS, BINS, josa } from "./config.js";

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (a) => a[(Math.random() * a.length) | 0];

/* 이 주문에 들어가는 속재료 — 빵과 계란을 뺀 나머지 */
export function fillsOf(order) {
  return order.grill.filter(k => k !== "bread" && k !== "egg").concat(order.direct);
}

/* 바닥난 칸. 방해 이벤트로 비든, 다 써서 비든 창고에서 채운다.
   이벤트 때만 채울 수 있게 두면 다섯 개를 만든 뒤 아무것도
   못 하고 서 있게 된다. */
export function emptyIng(S) {
  if (S.needRestock && S.stock[S.needRestock] <= 0) return S.needRestock;
  for (const b of BINS) if (S.stock[b.ing] <= 0) return b.ing;
  return null;
}

export function newGame() {
  const stock = {};
  for (const b of BINS) stock[b.ing] = CONFIG.stock0;
  return {
    state: "start",
    left: CONFIG.daySec,
    clockOn: false,

    stock,
    slots: [null, null, null],
    hand: null,
    pack: newPack(),

    guests: [],
    guestNo: 0,
    nextGuest: 2,

    served: 0, burnt: 0, score: 0, stars: [], lost: 0,

    sub: null,
    ev: null, evAt: CONFIG.eventFrom, evCount: 0,
    needRestock: null,

    tut: null,
    battle: null,
    over: null,
  };
}

function newPack() {
  return { base: null, egg: null, fills: [], top: false, reserve: 0,
           sauce: 0, sauced: false, sauceQ: null, errors: 0, pouring: false };
}

/* ============================================================
   들고 있는 것
   ============================================================ */
export function handName(h) {
  if (!h) return null;
  if (h.kind === "ing") {
    const n = ING[h.key].name;
    if (h.state === "burnt") return "탄 " + n;
    if (h.state === "cooked" || h.state === "under") return "구운 " + n;
    return n + (h.n > 1 ? " " + h.n + "장" : "");
  }
  if (h.kind === "sauce") return "소스통";
  if (h.kind === "toast") return "포장한 토스트";
  if (h.kind === "crate") return ING[h.ing].name + " 상자";
  return null;
}

/* ============================================================
   조준점이 닿은 것에 뭐라고 띄울까
   ============================================================
   focus = { station, slot?, ing?, gi? } 또는 null
   ============================================================ */
export function focusLabel(S, f) {
  if (!f || S.state !== "play") return null;
  const h = S.hand;

  if (f.station === "fridge" || f.station === "shelf") {
    if (!f.ing) return null;
    if (h && h.kind === "crate")
      return h.ing === f.ing ? ING[f.ing].name + " 채우기" : null;
    if (h) return null;
    if (S.stock[f.ing] <= 0) return ING[f.ing].name + " 없음";
    return ING[f.ing].name + " 집기";
  }

  if (f.station === "griddle") {
    const sl = S.slots[f.slot];
    if (h && h.kind === "ing" && h.state === "raw") {
      if (!ING[h.key].grill) return null;
      return sl ? null : "철판에 올리기";
    }
    if (h) return null;
    if (!sl) return null;
    if (sl.state === "raw") return "뒤집기";
    if (sl.state === "burnt") return "탄 것 집기";
    return "집기";
  }

  if (f.station === "pack") {
    const p = S.pack;
    if (h && h.kind === "ing" && h.state !== "burnt") return "포장대에 올리기";
    if (h && h.kind === "sauce") return p.top ? "길게 눌러 소스 뿌리기" : null;
    if (h) return null;
    if (p.reserve > 0 && p.egg && p.fills.length && !p.top) return "윗빵 덮기";
    if (p.top && p.sauced && !p.wrapped) return "포장하기";
    return null;
  }

  if (f.station === "sauce") {
    if (h) return null;
    return "소스통 들기";
  }

  if (f.station === "bin") {
    if (!h) return null;
    return h.kind === "ing" && h.state === "burnt" ? "버리기" : "버리기";
  }

  if (f.station === "crate") {
    if (h) return null;
    const k = emptyIng(S);
    return k ? ING[k].name + " 상자 들기" : null;
  }

  /* 냉장고 문 — 규칙이 아니라 손짓이다. 여는 일은 game.js 가 한다. */
  if (f.station === "door") return f.open ? "냉장고 닫기" : "냉장고 열기";

  if (f.station === "guest") {
    const g = S.guests[f.gi];
    if (!g || g.state !== "waiting") return null;
    if (h && h.kind === "toast") return "건네주기";
    return g.order.name + " 주문";
  }
  return null;
}

/* ============================================================
   [손] 버튼을 눌렀다
   ============================================================
   돌려주는 것: { ok, say, msg }
     say — LINES 의 열쇠 (혼잣말)
     msg — 짧은 알림. 없으면 조용히.
   ============================================================ */
export function use(S, f) {
  if (S.state !== "play" || !f) return no();
  const h = S.hand;

  /* --- 냉장고 · 선반 --- */
  if (f.station === "fridge" || f.station === "shelf") {
    if (!f.ing) return no();
    if (h && h.kind === "crate") {
      if (h.ing !== f.ing) return no("그 상자는 여기 칸이 아니다");
      S.stock[f.ing] += CONFIG.restockAdd;
      S.hand = null;
      if (S.needRestock === f.ing) S.needRestock = null;
      return ok("restock");
    }
    if (h) return no(null, "handFull");
    if (S.stock[f.ing] <= 0) return no(josa(ING[f.ing].name, "이가") + " 없다", "empty");
    S.stock[f.ing] -= 1;
    S.hand = { kind: "ing", key: f.ing, state: "raw", n: ING[f.ing].n };
    return ok("pick");
  }

  /* --- 철판 --- */
  if (f.station === "griddle") {
    const i = f.slot, sl = S.slots[i];
    if (h && h.kind === "ing" && h.state === "raw") {
      if (!ING[h.key].grill) return no(josa(ING[h.key].name, "은는") + " 굽지 않는다");
      if (sl) return no("이 칸은 차 있다");
      S.slots[i] = { key: h.key, cook: 0, state: "raw", n: h.n };
      S.hand = null;
      return ok("onGrill");
    }
    if (h) return no(null, "handFull");
    if (!sl) return no();
    if (sl.state === "raw") {
      /* 뒤집기 — 황금 구간이면 잘 익은 것 */
      if (sl.cook >= CONFIG.goldFrom && sl.cook <= CONFIG.goldTo) {
        sl.state = "cooked";
        return ok("gold");
      }
      sl.state = "under";
      return ok("early");
    }
    S.hand = { kind: "ing", key: sl.key, state: sl.state, n: sl.n };
    S.slots[i] = null;
    return ok(sl.state === "burnt" ? "burn" : null);
  }

  /* --- 소스대 --- */
  if (f.station === "sauce") {
    if (h) return no(null, "handFull");
    S.hand = { kind: "sauce" };
    return ok();
  }

  /* --- 쓰레기통 --- */
  if (f.station === "bin") {
    if (!h) return no();
    if (h.kind === "toast") { S.hand = null; return ok("binned"); }
    if (h.kind === "sauce") return no("소스통은 버리지 않는다");
    S.hand = null;
    return ok("binned");
  }

  /* --- 창고 상자 --- */
  if (f.station === "crate") {
    if (h) return no(null, "handFull");
    const k = emptyIng(S);
    if (!k) return no("아직 채울 게 없다");
    S.hand = { kind: "crate", ing: k };
    return ok();
  }

  /* --- 포장대 --- */
  if (f.station === "pack") return usePack(S);

  /* --- 손님 --- */
  if (f.station === "guest") {
    const g = S.guests[f.gi];
    if (!g || g.state !== "waiting") return no();
    if (!h || h.kind !== "toast") return no();
    return serve(S, g);
  }
  return no();
}

/* 쌓기는 빵 → 계란 → 속재료 → 빵 순서다.
   어긋나면 손에 든 채로 돌려보내고 감점만 적어 둔다. */
function usePack(S) {
  const p = S.pack, h = S.hand;

  if (h && h.kind === "ing") {
    if (h.state === "burnt") return no("탄 건 못 쓴다");
    const q = h.state === "cooked" ? 1 : (h.state === "under" ? CONFIG.underQ : 1);
    if (h.key === "bread") {
      if (p.base) { p.errors++; return no(null, "wrongOrder"); }
      p.base = { q: q };
      p.reserve = 1;            /* 윗장은 포장대에 두고 간다 */
      S.hand = null;
      return ok();
    }
    if (h.key === "egg") {
      if (!p.base || p.egg) { p.errors++; return no(null, "wrongOrder"); }
      p.egg = { q: q };
      S.hand = null;
      return ok();
    }
    /* 속재료 */
    if (!p.base || !p.egg || p.top) { p.errors++; return no(null, "wrongOrder"); }
    for (const f of p.fills) if (f.key === h.key) return no("벌써 올렸다");
    p.fills.push({ key: h.key, q: q });
    S.hand = null;
    return ok();
  }

  if (h && h.kind === "sauce") {
    if (!p.top) return no("빵을 덮고 나서 뿌리자");
    return no();              /* 뿌리는 것은 길게 누르기(useHold) */
  }
  if (h) return no(null, "handFull");

  /* 빈손 */
  if (p.reserve > 0 && p.egg && p.fills.length && !p.top) {
    p.top = true; p.reserve = 0;
    return ok();
  }
  if (p.top && p.sauced && !p.wrapped) {
    S.hand = { kind: "toast", toast: finishToast(S) };
    S.pack = newPack();
    return ok("wrapped");
  }
  return no();
}

/* 포장대에 쌓인 것을 한 덩이로 묶는다 */
function finishToast(S) {
  const p = S.pack;
  const qs = [p.base.q, p.egg.q];
  for (const f of p.fills) if (ING[f.key].grill) qs.push(f.q);
  let sum = 0;
  for (const q of qs) sum += q;
  return {
    cookQ: qs.length ? sum / qs.length : 0,
    fills: p.fills.map(f => f.key),
    sauceQ: p.sauceQ,
    errors: p.errors,
  };
}

/* ============================================================
   [손]을 누르고 있다 — 소스 뿌리기
   ============================================================ */
export function useHold(S, f, dt) {
  if (S.state !== "play") return false;
  const p = S.pack;
  const on = !!(f && f.station === "pack" && S.hand && S.hand.kind === "sauce" && p.top && !p.sauced);
  if (!on) { p.pouring = false; return false; }
  p.pouring = true;
  p.sauce = Math.min(1.4, p.sauce + dt / CONFIG.sauceSec);
  return true;
}

/* 손을 뗐다 — 뿌린 양을 매긴다 */
export function endHold(S) {
  const p = S.pack;
  if (!p.pouring) return null;
  p.pouring = false;
  if (p.sauce <= 0.05) return null;
  p.sauced = true;
  /* 소스통은 제자리로 돌아간다 — 들고 다니면 다음 재료를 못 든다 */
  if (S.hand && S.hand.kind === "sauce") S.hand = null;
  if (p.sauce >= CONFIG.sauceFrom && p.sauce <= CONFIG.sauceTo) { p.sauceQ = "good"; return "sauceGood"; }
  if (p.sauce > CONFIG.sauceTo) { p.sauceQ = "much"; return "sauceMuch"; }
  p.sauceQ = "thin";
  return "sauceThin";
}

/* ============================================================
   채점
   ============================================================ */
export function scoreToast(toast, order, patience) {
  const need = fillsOf(order);
  const got = toast.fills;
  let hit = 0, extra = 0;
  for (const k of need) if (got.indexOf(k) >= 0) hit++;
  for (const k of got) if (need.indexOf(k) < 0) extra++;
  const match = clamp(hit / Math.max(1, need.length) - extra * 0.3, 0, 1);

  const cook = Math.round(CONFIG.scoreCook * clamp(toast.cookQ, 0, 1));
  const stack = Math.round(
    Math.max(0, CONFIG.scoreStack - toast.errors * CONFIG.stackErrCost) * match);
  const sauce = toast.sauceQ === "good" ? CONFIG.scoreSauce
    : (toast.sauceQ ? Math.round(CONFIG.scoreSauce * 0.45) : 0);
  const wait = Math.round(CONFIG.scoreWait * clamp(patience, 0, 1));
  const total = clamp(cook + stack + sauce + wait, 0, 100);
  return { cook, stack, sauce, wait, total, stars: starsOf(total) };
}

export function starsOf(total) {
  if (total >= 90) return 5;
  if (total >= 75) return 4;
  if (total >= 55) return 3;
  if (total >= 35) return 2;
  return 1;
}

function serve(S, g) {
  const r = scoreToast(S.hand.toast, g.order, g.patience);
  S.score += r.total;
  S.served += 1;
  S.stars.push(r.stars);
  g.state = "served";
  g.leaveT = 1.2;
  g.stars = r.stars;
  S.hand = null;
  if (S.tut) endTutorial(S);
  return ok("served", null, r);
}

export function avgStars(S) {
  if (!S.stars.length) return 0;
  let n = 0;
  for (const s of S.stars) n += s;
  return n / S.stars.length;
}

/* ============================================================
   한 프레임
   ============================================================ */
export function tick(S, dt) {
  const out = [];
  if (S.sub) { S.sub.t -= dt; if (S.sub.t <= 0) S.sub = null; }
  if (S.ev) { S.ev.t -= dt; if (S.ev.t <= 0) S.ev = null; }
  if (S.state !== "play") return out;

  /* 철판 */
  for (let i = 0; i < S.slots.length; i++) {
    const sl = S.slots[i];
    if (!sl || sl.state !== "raw") continue;
    sl.cook += dt / CONFIG.cookSec;
    if (sl.cook >= CONFIG.burnAt) {
      sl.cook = CONFIG.burnAt;
      sl.state = "burnt";
      S.burnt += 1;
      out.push({ kind: "burn", slot: i });
    }
  }

  /* 손님 — 튜토리얼 동안에는 시계도 인내심도 멈춘다.
     배우는 중에 손님이 나가 버리면 뭘 잘못했는지 알 수가 없다. */
  for (let i = S.guests.length - 1; i >= 0; i--) {
    const g = S.guests[i];
    if (g.state === "served") {
      g.leaveT -= dt;
      if (g.leaveT <= 0) S.guests.splice(i, 1);
      continue;
    }
    if (S.tut) continue;
    g.patience -= dt / CONFIG.patienceSec;
    if (g.patience <= 0.3 && !g.mad) { g.mad = true; out.push({ kind: "mad", gi: i }); }
    if (g.patience <= 0) {
      g.state = "left";
      S.lost += 1;
      S.guests.splice(i, 1);
      out.push({ kind: "left" });
    }
  }

  if (!S.clockOn) return out;

  S.left -= dt;
  if (S.left <= 0) { S.left = 0; S.state = "end"; out.push({ kind: "end" }); return out; }

  S.nextGuest -= dt;
  if (S.nextGuest <= 0) {
    S.nextGuest = CONFIG.customerEvery;
    if (addGuest(S)) out.push({ kind: "guestIn" });
  }

  if (S.evCount < CONFIG.eventMax && CONFIG.daySec - S.left >= S.evAt) {
    S.evAt += CONFIG.eventGap;
    out.push({ kind: "event", ev: fireEvent(S) });
  }
  return out;
}

export function addGuest(S, forceKey) {
  const used = {};
  for (const g of S.guests) if (g.state === "waiting") used[g.spot] = 1;
  let spot = -1;
  for (let i = 0; i < GUEST_SPOTS.length; i++) if (!used[i]) { spot = i; break; }
  if (spot < 0) return false;
  S.guestNo += 1;
  const o = forceKey ? ORDERS.filter(x => x.key === forceKey)[0] : pick(ORDERS);
  S.guests.push({
    no: S.guestNo, order: o, patience: 1, spot: spot,
    who: S.guestNo % 2 ? "A" : "B", state: "waiting", mad: false, stars: 0, leaveT: 0,
  });
  return true;
}

function fireEvent(S) {
  const kinds = ["rush", "restock", "boss"];
  let k = pick(kinds);
  if (k === "restock" && S.needRestock) k = "boss";
  S.evCount += 1;
  if (k === "rush") {
    addGuest(S); addGuest(S);
    S.ev = { kind: "rush", t: 2.2 };
  } else if (k === "restock") {
    const b = pick(BINS);
    S.stock[b.ing] = 0;
    S.needRestock = b.ing;
    S.ev = { kind: "restock", t: 2.6, ing: b.ing };
  } else {
    S.ev = { kind: "boss", t: 3.4 };
  }
  return S.ev;
}

/* ============================================================
   지금 할 일 한 줄
   ============================================================
   손님 주문 중 아직 못 만든 것을 기준으로 다음 한 걸음만 알려준다.
   ============================================================ */
export function todoText(S, TODO) {
  if (S.state !== "play") return "";
  const h = S.hand, p = S.pack;

  if (S.needRestock) return TODO.restock;
  if (h && h.kind === "crate") return ING[h.ing].name + " 칸에 채우자";
  if (h && h.kind === "toast") return TODO.serve;
  if (h && h.kind === "sauce") return TODO.pour;
  if (h && h.kind === "ing" && h.state === "burnt") return TODO.binIt;

  for (let i = 0; i < S.slots.length; i++) {
    const sl = S.slots[i];
    if (sl && sl.state === "burnt") return TODO.binIt;
  }
  for (let i = 0; i < S.slots.length; i++) {
    const sl = S.slots[i];
    if (sl && sl.state === "raw" && sl.cook >= CONFIG.goldFrom) return TODO.flip;
  }

  if (emptyIng(S)) return TODO.restock;
  if (h && h.kind === "ing" && h.state === "raw")
    return ING[h.key].grill ? TODO.needGrill(ING[h.key].name) : TODO.stackFill(ING[h.key].name);
  if (h && h.kind === "ing") return TODO.toPack;

  if (p.top && p.sauced) return TODO.wrap;
  if (p.top) return TODO.sauce;
  if (p.base && p.egg && p.fills.length) return TODO.stackTop;
  if (p.base && p.egg) {
    const g = waitingOrder(S);
    const need = g ? fillsOf(g.order).filter(k => !p.fills.some(f => f.key === k)) : [];
    return need.length ? TODO.stackFill(ING[need[0]].name) : TODO.stackTop;
  }
  if (p.base) return TODO.stackEgg;

  /* 아직 안 깔았다 — 철판에 익은 게 있으면 그걸 옮기고, 없으면 재료부터 */
  for (const sl of S.slots) if (sl && sl.state !== "raw") return TODO.toPack;
  const g = waitingOrder(S);
  if (!g) return TODO.wait;
  const onGrill = {};
  for (const sl of S.slots) if (sl) onGrill[sl.key] = 1;
  for (const k of g.order.grill) if (!onGrill[k]) return TODO.needGrill(ING[k].name);
  return TODO.stackBase;
}

function waitingOrder(S) {
  for (const g of S.guests) if (g.state === "waiting") return g;
  return null;
}

/* ============================================================
   튜토리얼 — 첫 토스트 하나를 끝까지
   ============================================================ */
export function startTutorial(S) { S.tut = { i: 0 }; S.clockOn = false; }
export function endTutorial(S) {
  if (!S.tut) return false;
  S.tut = null;
  S.clockOn = true;
  return true;
}

/* 지금 어느 안내를 보여 줄까 */
export function tutStep(S) {
  if (!S.tut) return -1;
  const h = S.hand, p = S.pack;
  if (h && h.kind === "toast") return 7;
  if (p.top && p.sauced) return 6;
  if (h && h.kind === "sauce") return 6;
  if (p.top) return 5;
  if (p.base && p.egg) return 4;
  if (h && h.kind === "ing" && h.state !== "raw") return 4;
  for (const sl of S.slots) if (sl && sl.state === "raw" && sl.cook >= CONFIG.goldFrom) return 3;
  if (h && h.kind === "ing" && h.state === "raw") return 1;
  let onGrill = 0;
  for (const sl of S.slots) if (sl) onGrill++;
  if (onGrill >= 1) return 2;
  return 0;
}

/* ============================================================
   등급
   ============================================================ */
export function gradeOf(GRADES, score) {
  for (const g of GRADES) if (score >= g.min) return g;
  return GRADES[GRADES.length - 1];
}

/* ============================================================
   잔손
   ============================================================ */
function ok(say, msg, extra) { return { ok: true, say: say || null, msg: msg || null, extra: extra || null }; }
function no(msg, say) { return { ok: false, say: say || null, msg: msg || null }; }

export { clamp };
export const STATION_IDS = Object.keys(STATIONS);
