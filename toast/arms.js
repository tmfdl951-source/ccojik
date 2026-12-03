/* ============================================================
   꼬직 · 토스트 알바 — 내 두 팔
   ============================================================
   화면 아래 왼쪽과 오른쪽에 팔이 하나씩. 알바 유니폼 소매 +
   비닐장갑, 손목과 엄지까지만 구분되는 블록 형태다.

   팔은 다른 장면에 따로 담아 맨 마지막에 그린다. 가게와 같은
   장면에 두면 벽에 바짝 붙었을 때 팔이 벽을 뚫고 들어간다.

   바꿔 끼우려면 config.js 의 ASSET_MAP 에서
     armSleeve / armGlove  의 color 를 고치거나 img 를 적으면 된다.
   ============================================================ */
import * as THREE from "./vendor/three.module.min.js";
import { ASSET_MAP, CONFIG } from "./config.js";

const texLoader = new THREE.TextureLoader();
const cache = {};
function tex(path) {
  if (cache[path]) return cache[path];
  const t = texLoader.load(path);
  t.colorSpace = THREE.SRGBColorSpace;
  cache[path] = t;
  return t;
}

function box(w, h, d, color) {
  return new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color: color })
  );
}

const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

/* 한쪽 팔. side = +1 오른쪽 / -1 왼쪽 */
function makeArm(side) {
  const root = new THREE.Group();
  /* 화면 아래 바깥에서 안쪽 위로 뻗는다 */
  root.position.set(0.29 * side, -0.545, -0.16);
  root.rotation.set(0.20, 0.32 * side, -0.18 * side);

  const sleeveC = ASSET_MAP.armSleeve ? ASSET_MAP.armSleeve.color : 0x4F5B62;
  const gloveC = ASSET_MAP.armGlove ? ASSET_MAP.armGlove.color : 0xE8ECEA;

  /* 팔뚝 — 유니폼 소매 */
  const sleeve = box(0.095, 0.095, 0.3, sleeveC);
  sleeve.position.set(0, 0, -0.15);
  root.add(sleeve);
  /* 소맷부리 */
  const cuff = box(0.105, 0.105, 0.042, 0x39434A);
  cuff.position.set(0, 0, -0.305);
  root.add(cuff);

  /* 손 */
  const hand = new THREE.Group();
  hand.position.set(0, 0, -0.345);
  root.add(hand);
  const palm = box(0.09, 0.062, 0.13, gloveC);
  palm.position.set(0, 0, -0.07);
  hand.add(palm);
  /* 엄지 — 안쪽으로 */
  const thumb = box(0.033, 0.044, 0.066, gloveC);
  thumb.position.set(-0.055 * side, 0.004, -0.042);
  thumb.rotation.y = 0.35 * side;
  hand.add(thumb);
  /* 손가락 쪽을 살짝 좁혀 손 모양이 보이게 */
  const tip = box(0.078, 0.048, 0.046, gloveC);
  tip.position.set(0, -0.004, -0.145);
  hand.add(tip);

  return { root, hand, palm };
}

export function makeArms() {
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  scene.add(group);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xB8AE9E, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(0.6, 1.2, 0.8);
  scene.add(key);

  const R = makeArm(1), L = makeArm(-1);
  group.add(R.root); group.add(L.root);

  /* 들고 있는 것 — 양손 사이, 화면 가운데 아래 */
  const heldG = new THREE.Group();
  heldG.position.set(0, -0.375, -0.52);
  group.add(heldG);

  const heldArt = {};
  for (const k of ["bread", "egg", "ham", "cheese", "cabbage"]) {
    const a = ASSET_MAP[k];
    if (!a || !a.img) continue;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(a.size * 0.42, a.size * 0.42),
      new THREE.MeshBasicMaterial({
        map: tex(a.img), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide,
      })
    );
    m.rotation.x = -1.0;
    m.visible = false;
    heldG.add(m);
    heldArt[k] = m;
  }
  const heldSauce = new THREE.Group();
  {
    const b = box(0.048, 0.1, 0.048, 0xD2432F);
    const cap = box(0.026, 0.032, 0.026, 0xA32F20);
    cap.position.y = 0.06;
    heldSauce.add(b); heldSauce.add(cap);
  }
  heldSauce.visible = false; heldG.add(heldSauce);

  const heldToast = new THREE.Group();
  {
    const paper = box(0.145, 0.055, 0.11, 0xF2EFE6);
    const band = box(0.15, 0.02, 0.115, 0xE2603C);
    band.position.y = 0.01;
    heldToast.add(paper); heldToast.add(band);
  }
  heldToast.visible = false; heldG.add(heldToast);

  const heldCrate = box(0.14, 0.105, 0.115, ASSET_MAP.crate ? ASSET_MAP.crate.color : 0xB08A5A);
  heldCrate.visible = false; heldG.add(heldCrate);

  /* ---------------------------------------------------------
     움직임
     --------------------------------------------------------- */
  const st = {
    t: 0, swing: 0,
    lagYaw: 0, lagPitch: 0,
    poke: 0,              /* 집는 동작 0..1 */
    flip: 0,              /* 뒤집는 동작 */
    pose: "idle",         /* idle | sauce | serve */
    twoHand: false,
  };

  function poke() { st.poke = 1; }
  function flip() { st.flip = 1; }

  /* 손에 든 것을 바꾼다. 작은 재료는 오른손, 크고 무거운 것은 양손. */
  function setHeld(hand) {
    for (const k in heldArt) heldArt[k].visible = false;
    heldSauce.visible = false; heldToast.visible = false; heldCrate.visible = false;
    st.twoHand = false;
    if (!hand) return;
    if (hand.kind === "ing" && heldArt[hand.key]) {
      const m = heldArt[hand.key];
      m.visible = true;
      const v = hand.state === "burnt" ? 0.3 : (hand.state === "cooked" ? 0.74 : 0.94);
      m.material.color.setRGB(v, v * 0.97, v * 0.93);
    } else if (hand.kind === "sauce") { heldSauce.visible = true; st.twoHand = true; }
    else if (hand.kind === "toast") { heldToast.visible = true; st.twoHand = true; }
    else if (hand.kind === "crate") { heldCrate.visible = true; st.twoHand = true; }
  }

  function update(dt, s) {
    st.t += dt;
    const move = Math.max(0, Math.min(1, s.move || 0));
    const run = s.run ? 1.35 : 1;

    if (st.poke > 0) st.poke = Math.max(0, st.poke - dt / 0.25);
    if (st.flip > 0) st.flip = Math.max(0, st.flip - dt / 0.3);

    /* 시점을 돌리면 팔이 반 박자 늦게 따라온다 */
    st.lagYaw = damp(st.lagYaw, s.yaw || 0, 9, dt);
    st.lagPitch = damp(st.lagPitch, s.pitch || 0, 9, dt);
    let dy = (s.yaw || 0) - st.lagYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    group.position.x = Math.max(-0.1, Math.min(0.1, dy * 0.6));
    group.position.y = Math.max(-0.07, Math.min(0.07, ((s.pitch || 0) - st.lagPitch) * 0.5));
    group.rotation.z = Math.max(-0.1, Math.min(0.1, dy * 0.5));

    /* 숨 + 걸음 */
    const breath = Math.sin(st.t * 1.6) * 0.007;
    st.swing += dt * CONFIG.bobRate * move * run;
    const sw = Math.sin(st.swing) * move * 0.34 * run;

    const pose = st.pose;
    const two = st.twoHand || pose === "sauce" || pose === "serve";

    for (const [arm, side] of [[R, 1], [L, -1]]) {
      let x = 0.29 * side, y = -0.545 + breath, z = -0.16;
      let rx = 0.20, ry = 0.32 * side, rz = -0.18 * side;

      /* 걸을 때 번갈아 앞뒤로 */
      rx += sw * side * 0.28;
      z += sw * side * 0.05;

      if (two) {                       /* 양손으로 받쳐 든다 */
        x = 0.235 * side;
        y -= 0.055;
        z -= 0.02;
        ry = 0.46 * side;
      }
      if (pose === "serve") {          /* 앞으로 내민다 */
        z -= 0.1; y -= 0.055; rx -= 0.06;
      }
      if (pose === "sauce") {          /* 소스통을 함께 쥔다 */
        x = 0.215 * side; y -= 0.065; z -= 0.04; ry = 0.5 * side;
      }
      if (side > 0) {
        /* 오른손: 집을 때 뻗었다 돌아오고, 뒤집을 때 손목을 턴다 */
        const p = Math.sin(st.poke * Math.PI);
        z -= p * 0.2; y += p * 0.07;
        const f = Math.sin(st.flip * Math.PI);
        rz -= f * 1.25;
        z -= f * 0.08;
      } else if (st.flip > 0) {
        /* 왼손은 철판 옆을 짚는다 */
        const f = Math.sin(st.flip * Math.PI);
        x -= f * 0.05; z -= f * 0.1; y -= f * 0.02;
      }

      arm.root.position.set(x, y, z);
      arm.root.rotation.set(rx, ry, rz);
    }

    /* 들고 있는 것은 양손 사이 */
    heldG.position.set(0, -0.375 + breath + (two ? 0.005 : -0.02),
      -0.52 - (pose === "serve" ? 0.08 : 0));
    heldG.rotation.y = Math.sin(st.t * 0.9) * 0.05;
  }

  function setPose(p) { st.pose = p || "idle"; }

  return { scene, group, update, setHeld, setPose, poke, flip,
           arms: { R, L }, heldG };
}
