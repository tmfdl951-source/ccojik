/* ============================================================
   꼬직 · 토스트 알바 — 엮는 곳
   ============================================================
   그리기는 world.js, 걷기는 player.js, 규칙은 kitchen.js,
   화면 글자는 hud.js 다. 여기서는 손가락과 키보드를 받아서
   그 넷을 한 루프 안에서 돌린다.
   ============================================================ */
import * as THREE from "./vendor/three.module.min.js";
import { CONFIG, STATIONS, TUTORIAL, KEY, ING, josa } from "./config.js";
import { buildWorld } from "./world.js";
import { makeArms } from "./arms.js";
import { makePlayer } from "./player.js";
import * as K from "./kitchen.js";
import * as H from "./hud.js";

const $ = (id) => document.getElementById(id);
const app = $("app"), cv = $("cv");

let renderer, camera, world, player, S, arms, armCam;
let lastHandSig = "";
let paused = false, pouring = false, curFocus = null, curMesh = null;
let raf = 0, last = 0, fpsAcc = 0, fpsN = 0, fps = 0, fpsEl = null;
let stepSnd = 0;

/* ============================================================
   준비
   ============================================================ */
function boot() {
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  renderer.setPixelRatio(Math.min(CONFIG.maxPixelRatio, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  /* 세로 화면이라 시야각은 세로 기준이다. 68 도는 천장과 바닥만
     잔뜩 보여 준다 — 62 로 줄이고 처음부터 조금 숙여서 본다. */
  camera = new THREE.PerspectiveCamera(62, 1, 0.05, 40);
  world = buildWorld();
  world.scene.add(camera);

  /* 팔은 따로 — 벽에 바짝 붙어도 파묻히지 않게 맨 마지막에 그린다 */
  arms = makeArms();
  armCam = new THREE.PerspectiveCamera(62, 1, 0.02, 3);

  player = makePlayer(camera);
  S = K.newGame();

  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", () => setTimeout(resize, 150));

  /* 주소 뒤에 ?fps=1 을 붙이면 구석에 숫자가 뜬다 */
  if (/[?&]fps=1/.test(location.search)) {
    fpsEl = $("fpsBox");
    if (fpsEl) fpsEl.hidden = false;
  }
  applyQuality();

  H.setMuted(H.isMuted());
  H.fillHow(isTouch());
  H.fillRecipes();
  wire();

  S.battle = H.hashBattle(location.hash);
  if (S.battle) H.showBattle(S); else H.show("startOver");
  $("bootMsg").hidden = true;

  last = performance.now();
  raf = requestAnimationFrame(frame);
}

function isTouch() {
  try { return (navigator.maxTouchPoints || 0) > 0; } catch (_) { return false; }
}

function resize() {
  const w = app.clientWidth || 360, h = app.clientHeight || 640;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  /* three 의 fov 는 세로 기준이다. 세로로 긴 화면에서 세로 각을
     고정하면 가로로 보이는 폭이 1/3 로 줄어 가게가 안 보인다.
     그래서 가로 각을 잡고 세로를 거기서 끌어낸다. */
  const hFov = CONFIG.hFov * Math.PI / 180;
  const v = 2 * Math.atan(Math.tan(hFov / 2) / camera.aspect) * 180 / Math.PI;
  camera.fov = Math.max(58, Math.min(94, v));
  camera.updateProjectionMatrix();
  if (armCam) {
    armCam.aspect = camera.aspect;
    armCam.fov = camera.fov;
    armCam.updateProjectionMatrix();
  }
}

/* ============================================================
   한 프레임
   ============================================================ */
/* ============================================================
   무거울 때 덜어내는 차례
   ============================================================
   끊기면 켜져 있는 것부터 끈다 — 그림자, 김·연기 입자, 픽셀 비율.
   한 번 내려간 단계는 저절로 올라가지 않는다. 오르내리기를
   되풀이하면 그게 더 거슬린다.
   ============================================================ */
const QUALITY = [
  { shadows: true,  steam: 10, smoke: 12, pixel: 2,    name: "전부" },
  { shadows: false, steam: 10, smoke: 12, pixel: 2,    name: "그림자 끔" },
  { shadows: false, steam: 5,  smoke: 6,  pixel: 2,    name: "입자 절반" },
  { shadows: false, steam: 3,  smoke: 3,  pixel: 1.35, name: "픽셀 1.35" },
  { shadows: false, steam: 2,  smoke: 2,  pixel: 1,    name: "픽셀 1" },
];
let qLevel = 0, slowFor = 0;

function applyQuality() {
  const q = QUALITY[qLevel];
  world.setQuality(q);
  renderer.setPixelRatio(Math.min(q.pixel, window.devicePixelRatio || 1));
  resize();
}

function watchFps(sec) {
  if (qLevel >= QUALITY.length - 1 || fps <= 0) { slowFor = 0; return; }
  if (fps < 30) {
    slowFor += sec;
    if (slowFor > 2.5) { slowFor = 0; qLevel++; applyQuality(); }
  } else slowFor = Math.max(0, slowFor - sec);
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000) || 0;
  last = now;
  if (dt > 0) {
    fpsAcc += dt; fpsN++;
    if (fpsAcc >= 0.5) {
      fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
      watchFps(0.5);
      if (fpsEl) fpsEl.textContent = Math.round(fps) + " fps · " + QUALITY[qLevel].name;
    }
  }
  step(dt);
  renderer.render(world.scene, camera);
  /* 팔은 깊이를 지우고 그 위에 — 벽 안으로 들어가 보이지 않게 */
  renderer.autoClear = false;
  renderer.clearDepth();
  renderer.render(arms.scene, armCam);
  renderer.autoClear = true;
  raf = requestAnimationFrame(frame);
}

function step(dt) {
  const playing = S.state === "play" && !paused && !H.anyOverOpen();

  if (playing) {
    const before = { x: player.P.x, z: player.P.z };
    player.update(dt);
    const moved = Math.hypot(player.P.x - before.x, player.P.z - before.z);
    stepSnd += moved;
    if (stepSnd > 1.5) { stepSnd = 0; H.SFX.step(); }

    const f = player.focus(world.pickables);
    curFocus = f ? f.focus : null;
    curMesh = f ? f.mesh : null;

    if (pouring) {
      const on = K.useHold(S, curFocus, dt);
      if (on && Math.random() < 0.25) H.SFX.sauce();
      if (!on) pouring = false;
    }

    for (const e of K.tick(S, dt)) onEvent(e);

    /* 철판 가까이에서 지글거림이 커진다 */
    const g = STATIONS.griddle;
    const d = Math.hypot(player.P.x - g.cx, player.P.z - g.cz);
    let hot = 0;
    for (const sl of S.slots) if (sl && sl.state === "raw") hot++;
    H.sizzle(hot ? Math.max(0, 0.26 - d * 0.045) : 0);

    /* 튜토리얼 바닥 표시 */
    if (S.tut) {
      const i = K.tutStep(S);
      const t = TUTORIAL[Math.max(0, Math.min(TUTORIAL.length - 1, i))];
      const at = STATIONS[t.at].at;
      world.showMark(at[0], at[1]);
      $("tutText").textContent = t.say;
      guideTo(at[0], at[1]);
    } else { world.showMark(null); $("guideArrow").hidden = true; }
  } else {
    curFocus = null; curMesh = null;
    H.sizzle(0);
    K.tick(S, 0);   /* 자막·이벤트 타이머만 아주 조금 */
  }

  world.update(S, dt, playing ? curMesh : null, camera);

  /* 팔 */
  const sp = Math.hypot(player.P.vx, player.P.vz);
  arms.setPose(
    pouring ? "sauce"
      : (S.hand && S.hand.kind === "toast" && curFocus && curFocus.station === "guest"
        ? "serve" : "idle"));
  const sig = S.hand ? S.hand.kind + ":" + (S.hand.key || S.hand.ing || "") + ":" +
    (S.hand.state || "") : "";
  if (sig !== lastHandSig) { lastHandSig = sig; arms.setHeld(S.hand); }
  arms.update(dt, {
    move: playing ? Math.min(1, sp / CONFIG.walk) : 0,
    run: sp > CONFIG.walk * 1.15,
    yaw: player.P.yaw, pitch: player.P.pitch,
  });

  if (S.state === "play") H.frame(S, curFocus);
}

/* 가야 할 곳이 시야 밖이면 가장자리에 세모를 띄운다.
   세로 화면은 가로로 보이는 폭이 좁아서, 바닥 표시만으로는
   어느 쪽으로 돌아야 하는지 알 수가 없다. */
function guideTo(x, z) {
  const el = $("guideArrow");
  const want = Math.atan2(-(x - player.P.x), -(z - player.P.z));
  let rel = want - player.P.yaw;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const half = (CONFIG.hFov / 2 - 4) * Math.PI / 180;
  if (Math.abs(rel) <= half) { el.hidden = true; return; }
  el.hidden = false;
  el.className = "guide " + (rel > 0 ? "left" : "right");
}

function onEvent(e) {
  if (e.kind === "burn") { H.SFX.burn(); H.say(S, "burn"); }
  else if (e.kind === "guestIn") { H.SFX.bell(); H.say(S, "guestIn"); }
  else if (e.kind === "mad") H.say(S, "guestMad");
  else if (e.kind === "left") { H.uiToast("손님이 그냥 갔어요", 2000); H.SFX.no(); }
  else if (e.kind === "end") finish();
  else if (e.kind === "event") {
    if (!e.ev) return;
    if (e.ev.kind === "rush") { H.say(S, "rush"); H.SFX.bell(); }
    else if (e.ev.kind === "restock") {
      H.say(S, "empty");
      H.uiToast(josa(ING[e.ev.ing].name, "이가") + " 떨어졌어요");
      H.SFX.no();
    } else H.say(S, "boss");
  }
}

/* ============================================================
   [손]
   ============================================================ */
function handDown() {
  H.audioUnlock();
  if (S.state !== "play" || paused || H.anyOverOpen()) return;
  const f = curFocus;
  if (f && f.station === "pack" && S.hand && S.hand.kind === "sauce" &&
      S.pack.top && !S.pack.sauced) {
    pouring = true;
    $("handBtn").classList.add("on");
    return;
  }
  arms.poke();
  /* 냉장고 문은 가게 규칙이 아니라 손짓이다 */
  if (f && f.station === "door") {
    world.fridge.toggle();
    H.SFX.door();
    return;
  }
  act(K.use(S, f));
}

function handUp() {
  $("handBtn").classList.remove("on");
  if (!pouring) return;
  pouring = false;
  const k = K.endHold(S);
  if (k) { H.say(S, k); H.SFX.place(); }
}

function act(r) {
  if (!r) return;
  if (r.msg) H.uiToast(r.msg);
  if (r.say) H.say(S, r.say);
  if (!r.ok) { H.SFX.no(); return; }
  if (r.say === "gold" || r.say === "early") { H.SFX.flip(); arms.flip(); }
  else if (r.say === "served") { H.SFX.serve(); showStars(r.extra); popScore(r.extra); }
  else if (r.say === "pick") H.SFX.pick();
  else H.SFX.place();
}

/* 받은 점수가 손님 머리 위로 떠오른다 */
function popScore(r) {
  if (!r || !curFocus || curFocus.station !== "guest") return;
  const sp = world.guestSpot(curFocus.gi);
  if (sp) world.showScore(r.total, sp.x, 2.05, sp.z);
}

function showStars(r) {
  if (!r) return;
  H.uiToast("별 " + r.stars + " / 5  ·  " + r.total + "점", 1500);
}

/* ============================================================
   입력
   ============================================================ */
function wire() {
  /* --- 키보드 --- */
  addEventListener("keydown", (ev) => {
    if (ev.repeat) return;
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (k === "shift") player.P.keys.shift = true;
    else player.P.keys[k] = true;
    if (k === "e") handDown();
    if (k === "Escape" && document.pointerLockElement) document.exitPointerLock();
  });
  addEventListener("keyup", (ev) => {
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (k === "shift") player.P.keys.shift = false;
    else player.P.keys[k] = false;
    if (k === "e") handUp();
  });

  /* --- 마우스 (PC) --- */
  cv.addEventListener("click", () => {
    if (S.state !== "play" || H.anyOverOpen()) return;
    if (!isTouch() && !document.pointerLockElement) {
      try { cv.requestPointerLock(); } catch (_) {}
    }
  });
  addEventListener("mousemove", (ev) => {
    if (document.pointerLockElement === cv)
      player.addLook(ev.movementX * CONFIG.lookPC, ev.movementY * CONFIG.lookPC);
  });
  cv.addEventListener("mousedown", (ev) => {
    if (isTouch()) return;
    if (ev.button === 0 && document.pointerLockElement === cv) handDown();
  });
  addEventListener("mouseup", (ev) => { if (!isTouch() && ev.button === 0) handUp(); });
  cv.addEventListener("contextmenu", (ev) => ev.preventDefault());

  /* --- 손가락 --- */
  const stick = $("stick"), nub = $("stickNub"), hand = $("handBtn");
  let stickId = -1, lookId = -1, lookX = 0, lookY = 0;

  stick.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    stickId = ev.pointerId;
    try { stick.setPointerCapture(ev.pointerId); } catch (_) {}
    moveStick(ev);
  });
  stick.addEventListener("pointermove", (ev) => { if (ev.pointerId === stickId) moveStick(ev); });
  const endStick = (ev) => {
    if (ev.pointerId !== stickId) return;
    stickId = -1;
    player.P.stick.x = player.P.stick.y = 0;
    nub.style.transform = "";
  };
  stick.addEventListener("pointerup", endStick);
  stick.addEventListener("pointercancel", endStick);

  function moveStick(ev) {
    const r = stick.getBoundingClientRect();
    let dx = ev.clientX - (r.left + r.width / 2);
    let dy = ev.clientY - (r.top + r.height / 2);
    const max = r.width / 2;
    const d = Math.hypot(dx, dy);
    if (d > max) { dx = dx / d * max; dy = dy / d * max; }
    player.P.stick.x = dx / max;
    player.P.stick.y = dy / max;
    player.P.run = d > max * 0.85;
    nub.style.transform = "translate(" + dx + "px," + dy + "px)";
  }

  hand.addEventListener("pointerdown", (ev) => { ev.preventDefault(); handDown(); });
  hand.addEventListener("pointerup", (ev) => { ev.preventDefault(); handUp(); });
  hand.addEventListener("pointercancel", handUp);

  /* 오른쪽 아무 데나 쓸면 둘러본다 */
  cv.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse") return;
    if (ev.clientX < app.getBoundingClientRect().left + app.clientWidth * 0.42) return;
    lookId = ev.pointerId; lookX = ev.clientX; lookY = ev.clientY;
    try { cv.setPointerCapture(ev.pointerId); } catch (_) {}
  });
  cv.addEventListener("pointermove", (ev) => {
    if (ev.pointerId !== lookId) return;
    player.addLook((ev.clientX - lookX) * CONFIG.lookTouch, (ev.clientY - lookY) * CONFIG.lookTouch);
    lookX = ev.clientX; lookY = ev.clientY;
  });
  const endLook = (ev) => { if (ev.pointerId === lookId) lookId = -1; };
  cv.addEventListener("pointerup", endLook);
  cv.addEventListener("pointercancel", endLook);

  /* --- 단추 --- */
  $("startBtn").addEventListener("click", () => startRound(false));
  $("bStart").addEventListener("click", () => startRound(false));
  $("againBtn").addEventListener("click", () => { startRound(true); H.track("replay"); });
  $("vAgain").addEventListener("click", () => { startRound(true); H.track("replay"); });
  $("vBack").addEventListener("click", () => H.show("endOver"));
  $("vsBtn").addEventListener("click", () => H.showVs(S));
  $("saveBtn").addEventListener("click", () => H.saveShot(S));
  $("skipBtn").addEventListener("click", () => { K.endTutorial(S); $("tutBar").hidden = true; });

  $("recipeBtn").addEventListener("click", () => { openSheet("recipeOver"); });
  $("recipeClose").addEventListener("click", closeSheet);
  $("menuBtn").addEventListener("click", () => { openSheet("menuOver"); });
  $("menuClose").addEventListener("click", closeSheet);
  $("muteBtn").addEventListener("click", () => { H.audioUnlock(); H.setMuted(!H.isMuted()); });
  $("quitBtn").addEventListener("click", () => {
    paused = false; S.state = "start";
    $("hud").hidden = true;
    H.show("startOver");
  });

  $("shareBtn").addEventListener("click", () => {
    const saved = H.store.get(KEY.nick);
    if (saved) { H.shareScore(S, saved); return; }
    const inp = $("nickInput");
    if (inp) inp.value = "";
    H.show("nickOver");
    if (inp) setTimeout(() => { try { inp.focus(); } catch (_) {} }, 50);
  });
  $("nickOk").addEventListener("click", () => {
    const inp = $("nickInput");
    const v = (inp && inp.value ? inp.value : "").trim().slice(0, 12) || "친구";
    H.store.set(KEY.nick, v);
    H.show("endOver");
    H.shareScore(S, v);
  });
  $("nickCancel").addEventListener("click", () => H.show("endOver"));
  $("nickInput").addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") $("nickOk").click();
  });
}

function openSheet(id) {
  paused = true;
  if (document.pointerLockElement) document.exitPointerLock();
  H.show(id);
}
function closeSheet() {
  H.hideAll();
  paused = false;
}

/* ============================================================
   판의 시작과 끝
   ============================================================ */
function startRound(skipTut) {
  const battle = S ? S.battle : null;
  S = K.newGame();
  S.battle = battle;
  S.state = "play";
  player.reset();
  paused = false; pouring = false;
  H.resetHudCache();

  const first = !skipTut && H.store.get(KEY.tut) !== "1";
  /* 처음 하는 사람의 첫 손님은 가장 짧은 주문으로 — 야채계란은
     철판에 둘만 올리면 돼서 왕복이 한 번 적다 */
  if (first) { K.startTutorial(S); K.addGuest(S, "veg"); }
  else { S.clockOn = true; K.addGuest(S); }

  $("tutBar").hidden = !first;
  $("hud").hidden = false;
  $("stick").hidden = !isTouch();
  $("handBtn").hidden = !isTouch();
  H.hideAll();
  H.say(S, "open");
  H.audioUnlock();
  H.track("game_start");
}

function finish() {
  S.state = "end";
  S.clockOn = false;
  H.sizzle(0);
  $("hud").hidden = true;
  if (document.pointerLockElement) document.exitPointerLock();
  H.showEnd(S);
}

/* 튜토리얼이 끝나면(첫 손님을 보내면) 적어 둔다 */
let tutWas = false;
setInterval(() => {
  if (!S) return;
  if (tutWas && !S.tut) { H.store.set(KEY.tut, "1"); $("tutBar").hidden = true; }
  tutWas = !!S.tut;
}, 400);

/* ============================================================
   검사와 손으로 돌려 보기 위한 창구
   ============================================================ */
window.__toast = {
  get S() { return S; },
  get player() { return player; },
  get focus() { return curFocus; },
  get fps() { return fps; },
  get quality() {
    return { level: qLevel, name: QUALITY[qLevel].name,
             입자: world.partCount(), 픽셀비율: renderer.getPixelRatio(),
             그림자: world.sun.castShadow };
  },
  get paused() { return paused; },
  THREE, CONFIG, STATIONS, K, H,
  world: () => world, arms: () => arms, armCam: () => armCam,
  startRound, finish, handDown, handUp,
  /* 검사용 — 그 자리로 순간 이동하고 그쪽을 본다 */
  goTo(x, z, yaw) {
    player.P.x = x; player.P.z = z;
    if (yaw !== undefined) player.P.yaw = yaw;
    player.P.vx = player.P.vz = 0;
    player.update(0.016);
  },
  lookAt(x, z) {
    player.P.yaw = Math.atan2(-(x - player.P.x), -(z - player.P.z));
    player.P.pitch = -0.35;
    player.update(0.016);
  },
  /* 그 자리 앞에 서서 그 물체를 똑바로 본다.
     sel = { station, ing?, slot?, gi? } */
  target(sel) {
    const stId = sel.station === "guest" ? "counter" : sel.station;
    const st = STATIONS[stId];
    this.goTo(st.at[0], st.at[1]);
    return this.aim(sel);
  },
  /* 서 있는 자리는 그대로 두고 그쪽을 본다 */
  aim(sel) {
    const mesh = world.pickables.filter((m) => {
      const f = m.userData.focus;
      if (!f || f.station !== sel.station) return false;
      if (sel.ing !== undefined && f.ing !== sel.ing) return false;
      if (sel.slot !== undefined && f.slot !== sel.slot) return false;
      if (sel.gi !== undefined && f.gi !== sel.gi) return false;
      return true;
    })[0];
    if (!mesh) return null;
    const p = new THREE.Vector3();
    mesh.getWorldPosition(p);
    const dx = p.x - player.P.x, dz = p.z - player.P.z;
    player.P.yaw = Math.atan2(-dx, -dz);
    player.P.pitch = Math.atan2(p.y - CONFIG.eyeH, Math.hypot(dx, dz));
    player.update(0.016);
    const f = player.focus(world.pickables);
    curFocus = f ? f.focus : null;
    curMesh = f ? f.mesh : null;
    return curFocus;
  },
  setFocus(f) { curFocus = f; },
  step,
  /* 검사용 — 루프를 세우고 같은 순간을 다시 그린다 */
  pauseLoop(v) {
    if (v) { if (raf) cancelAnimationFrame(raf); raf = 0; }
    else if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  },
  renderOnce() {
    renderer.render(world.scene, camera);
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(arms.scene, armCam);
    renderer.autoClear = true;
  },
};

if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", boot, { once: true });
else boot();
