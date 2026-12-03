/* ============================================================
   꼬직 · 토스트 알바 — 화면에 얹는 것
   ============================================================
   HUD 글자, 덮개(시작·레시피·메뉴·결과·대결), 소리, 도전장,
   결과 이미지. 3D 는 전혀 건드리지 않는다.

   별은 글자(기호)로 찍지 않고 도형으로 그린다 — 기기마다 모양이
   달라지고, 이 저장소는 기호 문자를 쓰지 않는다.
   ============================================================ */
import {
  CONFIG, LINES, GRADES, TODO, ORDERS, ING, BATTLE, KEY,
} from "./config.js";
import {
  avgStars, gradeOf, fillsOf, todoText, handName, focusLabel,
} from "./kitchen.js";

const $ = (id) => document.getElementById(id);
const pick = (a) => a[(Math.random() * a.length) | 0];
const FONT = "Pretendard, system-ui, sans-serif";

export const store = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
};

export function track(name) {
  try {
    if (window.SiteAnalytics && window.SiteAnalytics.track) window.SiteAnalytics.track(name);
  } catch (_) {}
}

/* ============================================================
   소리 — 음원 파일 없이 Web Audio 로
   ============================================================ */
const SND = { ctx: null, master: null, sizzle: null, muted: store.get(KEY.mute) === "1" };

function noiseBuf(ctx, sec) {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

export function audioUnlock() {
  if (SND.ctx) { if (SND.ctx.state === "suspended") SND.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = SND.muted ? 0 : 0.8;
    master.connect(ctx.destination);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf(ctx, 2);
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = 0.6;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start();
    SND.ctx = ctx; SND.master = master; SND.sizzle = g;
  } catch (_) {}
}

function tone(freq, dur, type, vol, slideTo) {
  if (!SND.ctx || SND.muted) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type || "sine";
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(SND.master);
  o.start(t); o.stop(t + dur + 0.02);
}

function burst(dur, freq, q, vol) {
  if (!SND.ctx || SND.muted) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf(ctx, Math.max(0.06, dur));
  const f = ctx.createBiquadFilter();
  f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q || 1;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol || 0.22, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(SND.master);
  s.start(t); s.stop(t + dur + 0.02);
}

export const SFX = {
  pick:  () => tone(620, 0.07, "triangle", 0.1),
  place: () => { tone(170, 0.13, "sine", 0.2, 95); burst(0.08, 600, 1.2, 0.09); },
  flip:  () => { burst(0.24, 1700, 0.5, 0.2); tone(430, 0.13, "triangle", 0.09, 740); },
  sauce: () => tone(1400, 0.05, "square", 0.05),
  bell:  () => { tone(1760, 0.1, "sine", 0.16); setTimeout(() => tone(2340, 0.13, "sine", 0.12), 95); },
  burn:  () => { tone(150, 0.34, "square", 0.14, 70); burst(0.3, 320, 0.7, 0.12); },
  no:    () => tone(220, 0.14, "square", 0.09, 150),
  serve: () => { tone(660, 0.1, "triangle", 0.13); setTimeout(() => tone(880, 0.16, "triangle", 0.11), 95); },
  step:  () => burst(0.06, 320, 1.6, 0.045),
  door:  () => { burst(0.22, 240, 1.1, 0.14); tone(120, 0.18, "sine", 0.12, 80); },
};

/* 철판 가까이 갈수록 지글거림이 커진다 */
export function sizzle(level) {
  if (!SND.sizzle) return;
  const want = SND.muted ? 0 : Math.min(0.26, level);
  SND.sizzle.gain.value += (want - SND.sizzle.gain.value) * 0.12;
}

export function setMuted(m) {
  SND.muted = !!m;
  store.set(KEY.mute, SND.muted ? "1" : "0");
  if (SND.master) SND.master.gain.value = SND.muted ? 0 : 0.8;
  const b = $("muteBtn");
  if (b) { b.textContent = SND.muted ? "소리 켜기" : "소리 끄기";
           b.setAttribute("aria-pressed", SND.muted ? "true" : "false"); }
}
export function isMuted() { return SND.muted; }

/* ============================================================
   별 다섯 개 — 도형으로
   ============================================================ */
export function starRow(n) {
  let h = "";
  for (let i = 0; i < 5; i++) h += '<i class="st' + (i < Math.round(n) ? " on" : "") + '"></i>';
  return h;
}

export function starPath(g, cx, cy, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const rr = i % 2 ? r * 0.46 : r;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.closePath();
}

/* ============================================================
   덮개
   ============================================================ */
const OVERS = ["startOver", "battleOver", "recipeOver", "menuOver",
               "endOver", "vsOver", "nickOver"];
export function hideAll() { for (const id of OVERS) { const e = $(id); if (e) e.hidden = true; } }
export function show(id) { hideAll(); const e = $(id); if (e) e.hidden = false; }
export function anyOverOpen() {
  for (const id of OVERS) { const e = $(id); if (e && !e.hidden) return true; }
  return false;
}

let toastT = null;
export function uiToast(text, ms) {
  const e = $("toast");
  if (!e) return;
  e.textContent = text;
  e.hidden = false;
  if (toastT) clearTimeout(toastT);
  toastT = setTimeout(() => { e.hidden = true; }, ms || 1600);
}

export function say(S, key) {
  const arr = LINES[key];
  if (!arr) return;
  S.sub = { text: pick(arr), t: CONFIG.subSec };
}

/* ============================================================
   매 프레임 HUD
   ============================================================ */
let lastTodo = "", lastAct = "", lastHeld = "", lastClock = "", lastStars = -1;

export function frame(S, focus) {
  /* 시계 — 11:00 에서 14:00 까지 */
  const done = (CONFIG.daySec - S.left) / CONFIG.daySec;
  const hour = CONFIG.clockFrom + (CONFIG.clockTo - CONFIG.clockFrom) * Math.min(1, Math.max(0, done));
  const hh = Math.floor(hour), mm = Math.floor((hour - hh) * 60);
  const cl = hh + ":" + String(mm).padStart(2, "0");
  if (cl !== lastClock) { lastClock = cl; $("clock").textContent = cl; }
  $("leftSec").textContent = Math.ceil(S.left) + "초";

  const av = avgStars(S);
  const rounded = Math.round(av * 10);
  if (rounded !== lastStars) {
    lastStars = rounded;
    $("stars").innerHTML = '<span class="pill">' + starRow(av) +
      (S.stars.length ? '<em class="avg">' + av.toFixed(1) + "</em>" : "") + "</span>";
  }

  const lab = focusLabel(S, focus);
  const act = $("act");
  if ((lab || "") !== lastAct) {
    lastAct = lab || "";
    act.hidden = !lab;
    if (lab) act.textContent = lab;
  }

  const hn = handName(S.hand);
  const held = $("held");
  if ((hn || "") !== lastHeld) {
    lastHeld = hn || "";
    held.hidden = !hn;
    if (hn) held.textContent = "들고 있음: " + hn;
  }

  /* 할 일 안내는 한 곳에서 한 문장만.
     튜토리얼 동안에는 위 배너가 말하므로 아래는 비워 둔다 —
     둘이 각자 다른 걸음을 가리키면 둘 다 못 믿게 된다. */
  const td = S.tut ? "" : todoText(S, TODO);
  if (td !== lastTodo) { lastTodo = td; $("todo").textContent = td; }

  const sub = $("sub");
  if (S.sub) { sub.hidden = false; sub.textContent = S.sub.text; }
  else sub.hidden = true;
}

export function resetHudCache() {
  lastTodo = lastAct = lastHeld = lastClock = ""; lastStars = -1;
}

/* ============================================================
   시작 화면 · 레시피
   ============================================================ */
export function fillHow(touch) {
  const rows = touch
    ? ["왼쪽 아래 <b>조이스틱</b>으로 걷고, 오른쪽을 <b>쓸어</b> 둘러봅니다",
       "가운데 조준점을 맞추고 <b>[손]</b> 버튼으로 집고 놓습니다",
       "소스는 [손] 버튼을 <b>길게</b> 누릅니다"]
    : ["<b>WASD</b> 로 걷고 <b>마우스</b>로 둘러봅니다 (Shift 달리기)",
       "화면을 한 번 클릭하면 시점이 잠깁니다",
       "조준점을 맞추고 <b>클릭</b> 또는 <b>E</b>, 소스는 <b>길게</b>"];
  $("howList").innerHTML = rows.map(r => "<li>" + r + "</li>").join("");
}

export function fillRecipes() {
  $("recipeList").innerHTML = ORDERS.map(o => {
    const f = fillsOf(o).map(k => ING[k].name).join(" · ");
    return '<div class="rec"><b>' + o.name + "</b><p>빵 · 계란 · " + f +
      "<br>철판: " + o.grill.map(k => ING[k].name).join(" · ") +
      (o.direct.length ? " / 바로: " + o.direct.map(k => ING[k].name).join(" · ") : "") +
      "</p></div>";
  }).join("");
}

/* ============================================================
   결과
   ============================================================ */
export function showEnd(S) {
  const gr = gradeOf(GRADES, S.score);
  S.over = gr;
  $("eGrade").textContent = gr.name;
  $("eScore").textContent = String(S.score);
  $("eSay").textContent = gr.say;
  $("eServed").textContent = S.served + "명";
  $("eBurnt").textContent = S.burnt + "개";
  const av = avgStars(S);
  $("eStars").innerHTML = starRow(av) +
    (S.stars.length ? '<em class="avg">' + av.toFixed(1) + "</em>" : "");
  const sh = $("shareBtn"), off = $("shareOff");
  if (sh) sh.disabled = !BATTLE.base;
  if (off) off.hidden = !!BATTLE.base;
  const vs = $("vsBtn"); if (vs) vs.hidden = !S.battle;
  show("endOver");
  track("game_complete");
}

export function showVs(S) {
  const b = S.battle;
  if (!b) return false;
  $("vScore").textContent = b.score + " VS " + S.score;
  $("vNames").textContent = b.nick + " · 나";
  $("vVerdict").textContent = S.score > b.score ? "내가 이겼다."
    : (S.score < b.score ? "졌다. 한 번 더." : "무승부. 한 번 더.");
  show("vsOver");
  track("battle_result");
  return true;
}

export function showBattle(S) {
  const b = S.battle;
  if (!b) return false;
  $("bWho").textContent = b.nick + "의 알바 기록";   /* 남이 보낸 글자 — textContent */
  $("bCount").textContent = String(b.score);
  show("battleOver");
  track("battle_open");
  return true;
}

/* ============================================================
   도전장 — 주소 해시 한 줄. 서버도 DB 도 없다.
   ============================================================
   링크의 숫자는 누구나 고칠 수 있다. 친구끼리 견주는 용도일 뿐
   순위나 보상에는 쓰지 않는다.
   ============================================================ */
export function makeToken(rec) {
  const json = JSON.stringify({
    n: String(rec.nick == null ? "" : rec.nick).slice(0, BATTLE.nickMax),
    s: rec.score, v: rec.served, b: rec.burnt, t: rec.stars,
  });
  const b64 = btoa(unescape(encodeURIComponent(json)));
  return "v1." + b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function parseToken(token) {
  try {
    if (!token || String(token).indexOf("v1.") !== 0) return null;
    let b = String(token).slice(3).replace(/-/g, "+").replace(/_/g, "/");
    while (b.length % 4) b += "=";
    const d = JSON.parse(decodeURIComponent(escape(atob(b))));
    if (!d || typeof d !== "object") return null;
    if (typeof d.s !== "number" || !isFinite(d.s) || d.s < 0 || d.s > 99999) return null;
    const clean = (n) => String(n == null ? "친구" : n)
      .replace(/[\u0000-\u001f<>]/g, "").slice(0, BATTLE.nickMax) || "친구";
    const num = (v) => { const x = Math.round(+v); return isFinite(x) && x > 0 ? x : 0; };
    const st = +d.t;
    return { nick: clean(d.n), score: Math.round(d.s), served: num(d.v),
             burnt: num(d.b), stars: isFinite(st) && st > 0 ? Math.min(5, st) : 0 };
  } catch (_) { return null; }
}

export function hashBattle(hash) {
  const h = String(hash == null ? "" : hash);
  if (h.indexOf("#battle/") !== 0) return null;
  return parseToken(h.slice(8));
}

function buildUrl(token) {
  if (!BATTLE.base) return "";
  return BATTLE.base.split("#")[0] + "#battle/" + token;
}

let shareBusy = false;
function isTouch() { try { return (navigator.maxTouchPoints || 0) > 0; } catch (_) { return false; } }

export function shareScore(S, nick) {
  if (shareBusy) return "busy";
  const url = buildUrl(makeToken({
    nick: nick || "친구", score: S.score, served: S.served,
    burnt: S.burnt, stars: +avgStars(S).toFixed(1),
  }));
  if (!url) return "off";
  const text = "토스트 알바 점심 러시, 나는 " + S.score + "점. 이길 수 있으면 해보세요.";
  track("share");
  shareBusy = true;
  const free = () => { shareBusy = false; };
  if (isTouch() && navigator.share) {
    try {
      const p = navigator.share({ title: BATTLE.title, text: text, url: url });
      if (p && p.then) p.then(free, free); else free();
    } catch (_) { free(); }
    return "share";
  }
  const full = BATTLE.title + "\n" + text + "\n" + url;
  const done = () => { uiToast("도전장 링크가 복사됐어요!", 2000); free(); };
  const fail = () => { showLink(url); free(); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      const p = navigator.clipboard.writeText(full);
      if (p && p.then) p.then(done, fail); else done();
    } catch (_) { fail(); }
    return "clipboard";
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = full;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    done();
    return "exec";
  } catch (_) { fail(); return "prompt"; }
}

function showLink(url) {
  try { if (window.prompt) window.prompt("도전장 링크", url); } catch (_) {}
  uiToast("복사하지 못했어요", 2000);
}

/* ============================================================
   결과 이미지 — 등급 카드 한 장
   ============================================================ */
export function saveShot(S) {
  let c;
  try { c = document.createElement("canvas"); } catch (_) { return false; }
  const W = 1080, H = 1350;
  c.width = W; c.height = H;
  const x = c.getContext("2d");
  if (!x) return false;
  const gr = S.over || gradeOf(GRADES, S.score);

  x.fillStyle = "#FFF8EC"; x.fillRect(0, 0, W, H);
  x.strokeStyle = "#2B241F"; x.lineWidth = 10;
  x.strokeRect(34, 34, W - 68, H - 68);

  x.textAlign = "center";
  x.fillStyle = "#2B241F"; x.font = "800 34px " + FONT;
  x.fillText("꼬직토스트", W / 2, 150);
  x.fillStyle = "#9A9087"; x.font = "800 44px " + FONT;
  x.fillText("오늘 영업 끝", W / 2, 240);

  x.fillStyle = "#B8462A";
  x.font = "900 " + (gr.name.length > 12 ? 52 : 64) + "px " + FONT;
  x.fillText(gr.name, W / 2, 352);

  const num = String(S.score);
  x.fillStyle = "#2B241F"; x.font = "900 190px " + FONT;
  const nw = x.measureText(num).width;
  x.font = "800 50px " + FONT;
  const uw = x.measureText("점").width;
  const left = (W - (nw + 10 + uw)) / 2;
  x.textAlign = "left";
  x.font = "900 190px " + FONT; x.fillText(num, left, 552);
  x.font = "800 50px " + FONT; x.fillText("점", left + nw + 10, 552);
  x.textAlign = "center";

  /* 별 다섯 — 도형으로 */
  const av = avgStars(S), n = Math.round(av);
  for (let i = 0; i < 5; i++) {
    starPath(x, W / 2 - 160 + i * 80, 630, 30);
    x.fillStyle = i < n ? "#E2A33C" : "#E4DED2";
    x.fill();
  }

  x.font = "600 34px " + FONT; x.fillStyle = "#6E645B";
  x.fillText(gr.say, W / 2, 724);

  const rows = [["서빙", S.served + "명"], ["태운 개수", S.burnt + "개"],
                ["평균 별점", av.toFixed(1)]];
  for (let i = 0; i < rows.length; i++) {
    const y = 840 + i * 108;
    x.strokeStyle = "#D7D1C5"; x.lineWidth = 2;
    x.beginPath(); x.moveTo(140, y + 40); x.lineTo(W - 140, y + 40); x.stroke();
    x.textAlign = "left"; x.font = "600 40px " + FONT; x.fillStyle = "#9A9087";
    x.fillText(rows[i][0], 140, y);
    x.textAlign = "right"; x.font = "800 44px " + FONT; x.fillStyle = "#2B241F";
    x.fillText(rows[i][1], W - 140, y);
  }

  x.textAlign = "center"; x.font = "700 34px " + FONT; x.fillStyle = "#9A9087";
  x.fillText("@ccojik.dh", W / 2, H - 90);

  try {
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = "toast-" + S.score + "점.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    uiToast("저장했습니다");
    track("save_result");
    return true;
  } catch (_) {
    uiToast("저장하지 못했어요");
    return false;
  }
}
