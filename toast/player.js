/* ============================================================
   꼬직 · 토스트 알바 — 걸어 다니는 사람
   ============================================================
   1인칭 카메라, 가구 충돌, 걸을 때의 흔들림, 그리고 조준점이
   무엇에 닿았는지. 입력을 받는 곳(조이스틱·키보드·드래그)은
   game.js 이고 여기는 받은 값으로 움직이기만 한다.
   ============================================================ */
import * as THREE from "./vendor/three.module.min.js";
import { CONFIG, ROOM, START } from "./config.js";
import { colliders } from "./world.js";

const HALF_W = ROOM.w / 2 - 0.12;
/* 방이 cz 만큼 남쪽으로 밀려 있다 */
const Z0 = ROOM.cz - ROOM.d / 2 + 0.12, Z1 = ROOM.cz + ROOM.d / 2 - 0.12;

export function makePlayer(camera) {
  const boxes = colliders();
  const ray = new THREE.Raycaster();
  ray.far = CONFIG.reach;
  const mid = new THREE.Vector2(0, 0);

  const P = {
    x: START.x, z: START.z, yaw: START.yaw, pitch: START.pitch,
    vx: 0, vz: 0, bob: 0, run: false,
    stick: { x: 0, y: 0 },
    keys: Object.create(null),
  };

  function reset() {
    P.x = START.x; P.z = START.z; P.yaw = START.yaw; P.pitch = START.pitch;
    P.vx = P.vz = 0; P.bob = 0;
    P.stick.x = P.stick.y = 0;
    P.keys = Object.create(null);
  }

  function addLook(dx, dy) {
    P.yaw -= dx;
    P.pitch = Math.max(-1.25, Math.min(0.9, P.pitch - dy));
  }

  /* 원이 네모를 밀고 들어가지 못하게 — 가장 얕은 쪽으로 빼낸다 */
  function pushOut(x, z) {
    const r = CONFIG.playerR;
    for (const b of boxes) {
      if (x < b.x0 - r || x > b.x1 + r || z < b.z0 - r || z > b.z1 + r) continue;
      const dxL = x - (b.x0 - r), dxR = (b.x1 + r) - x;
      const dzT = z - (b.z0 - r), dzB = (b.z1 + r) - z;
      const m = Math.min(dxL, dxR, dzT, dzB);
      if (m === dxL) x = b.x0 - r;
      else if (m === dxR) x = b.x1 + r;
      else if (m === dzT) z = b.z0 - r;
      else z = b.z1 + r;
    }
    return [Math.max(-HALF_W, Math.min(HALF_W, x)),
            Math.max(Z0, Math.min(Z1, z))];
  }

  function update(dt) {
    /* 가고 싶은 방향 */
    let ix = P.stick.x, iz = P.stick.y;
    const k = P.keys;
    if (k.w || k.ArrowUp) iz -= 1;
    if (k.s || k.ArrowDown) iz += 1;
    if (k.a || k.ArrowLeft) ix -= 1;
    if (k.d || k.ArrowRight) ix += 1;
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }

    const speed = (P.run || k.shift) ? CONFIG.run : CONFIG.walk;
    const s = Math.sin(P.yaw), c = Math.cos(P.yaw);
    /* 카메라는 제 앞쪽이 -z 다. yaw 가 θ 일 때
         앞 = (-sinθ, -cosθ),  오른쪽 = (cosθ, -sinθ)
       W 는 iz = -1 이므로 앞으로 iz 만큼 간다고 보면 된다. */
    const wantX = (ix * c + iz * s) * speed;
    const wantZ = (iz * c - ix * s) * speed;

    const a = 1 - Math.exp(-CONFIG.accel * dt);
    P.vx += (wantX - P.vx) * a;
    P.vz += (wantZ - P.vz) * a;

    const moved = Math.hypot(P.vx, P.vz);
    const next = pushOut(P.x + P.vx * dt, P.z + P.vz * dt);
    P.x = next[0]; P.z = next[1];

    /* 걸을 때 눈높이가 아주 약하게 오르내린다 */
    P.bob += dt * CONFIG.bobRate * Math.min(1, moved / CONFIG.walk);
    const bobY = Math.sin(P.bob) * CONFIG.bobAmp * Math.min(1, moved / CONFIG.walk);

    camera.position.set(P.x, CONFIG.eyeH + bobY, P.z);
    camera.rotation.set(P.pitch, P.yaw, 0, "YXZ");
    /* 조준은 그리기 전에 한다. 행렬을 지금 갱신하지 않으면
       한 프레임 전 자리에서 레이를 쏘게 된다. */
    camera.updateMatrixWorld(true);
  }

  /* 화면 한가운데에서 쏴서 가장 가까운 것을 집는다 */
  function focus(pickables) {
    ray.setFromCamera(mid, camera);
    const hit = ray.intersectObjects(pickables, false);
    for (const h of hit) {
      const f = h.object.userData.focus;
      if (!f) continue;
      if (f.station === "guest" && f.gi < 0) continue;
      return { focus: f, mesh: h.object, dist: h.distance };
    }
    return null;
  }

  return { P, update, focus, reset, addLook };
}
