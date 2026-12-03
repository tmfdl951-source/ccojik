/* ============================================================
   꼬직 · 토스트 알바 — 가게를 세운다
   ============================================================
   블록형 로우폴리. 3D 모델 파일이 없으므로 가구는 전부 박스고,
   먹을 것과 사람은 받은 그림을 세워 놓는 판(빌보드)으로 쓴다.
   ASSET_MAP 에 model 이 생기면 그때 그 자리만 바꿔 끼우면 된다.

   굽기 게이지·남은 개수·주문 말풍선처럼 글자가 들어가는 것은
   작은 캔버스를 그려 붙인다. 바뀔 때만 다시 그린다.
   ============================================================ */
import * as THREE from "./vendor/three.module.min.js";
import {
  CONFIG, ROOM, STATIONS, ASSET_MAP, GRIDDLE_SLOTS, GUEST_SPOTS, BINS, ING, ORDERS,
} from "./config.js";

const texLoader = new THREE.TextureLoader();
const texCache = {};

function tex(path) {
  if (texCache[path]) return texCache[path];
  const t = texLoader.load(path);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache[path] = t;
  return t;
}

const FONT = "Pretendard, system-ui, sans-serif";

/* ============================================================
   떠 있는 판 — 이름표 · 게이지 · 말풍선 전부 이걸로 만든다
   ============================================================
   지키는 것 네 가지:
     1) 글자 폭을 먼저 재고 좌우 24 · 상하 16 여백을 더해 판을 만든다.
        글자 수가 달라지면 판도 같이 커진다 — 잘릴 일이 없다.
     2) 늘 카메라를 정면으로 본다(스프라이트).
     3) 가구에 파묻히지 않는다(depthTest 끄고 맨 위에 그린다).
     4) 화면 가장자리에서 잘리면 안쪽으로 밀어 넣고,
        멀어지면 서서히 사라진다. — update 의 facePanels 가 한다.
   ============================================================ */
const PX = 0.0019;            /* 캔버스 1px 이 세계에서 몇 m 인가 */
const PAD_X = 24, PAD_Y = 16;
const panels = [];            /* 매 프레임 손봐야 하는 판들 */

function makePanel(opt) {
  const c = document.createElement("canvas");
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({
    map: t, transparent: true,
    depthTest: false, depthWrite: false,   /* 벽·가구에 파묻히지 않게 */
  });
  const s = new THREE.Sprite(m);
  s.renderOrder = 10 + panels.length;
  s.userData.fade = opt && opt.fade !== undefined ? opt.fade : 2.5;
  s.userData.base = 1;

  /* draw(ctx, w, h) 를 주면 그 안에서 그린다. w/h 는 measure 가 정한다.
     ---------------------------------------------------------------
     캔버스 크기가 바뀌면 텍스처를 새로 만든다. three 는 WebGL2 에서
     텍스처 저장소를 한 번 잡으면 크기를 못 바꾸기 때문에, 캔버스만
     키우고 needsUpdate 를 올리면 예전 그림이 그대로 남는다.
     (말풍선이 "기다리는 중" 에서 별점으로 안 바뀌던 까닭)
     --------------------------------------------------------------- */
  s.userData.paint = (measure, draw) => {
    const g0 = c.getContext("2d");
    const size = measure(g0);                       /* { w, h } */
    const resized = (c.width !== size.w || c.height !== size.h);
    if (resized) { c.width = size.w; c.height = size.h; }
    const g = c.getContext("2d");
    g.clearRect(0, 0, c.width, c.height);
    draw(g, c.width, c.height);
    if (resized) {
      const old = s.material.map;
      const nt = new THREE.CanvasTexture(c);
      nt.colorSpace = THREE.SRGBColorSpace;
      s.material.map = nt;
      s.material.needsUpdate = true;
      if (old) old.dispose();
    } else s.material.map.needsUpdate = true;
    /* 실제 크기는 facePanels 가 거리를 보고 정한다 */
    s.userData.cw = c.width; s.userData.ch = c.height;
    s.scale.set(c.width * PX, c.height * PX, 1);
  };
  panels.push(s);
  return s;
}

/* 흰 둥근 사각형 바탕 */
function cardBg(g, w, h) {
  g.fillStyle = "#FFFCF4";
  g.beginPath(); g.roundRect(3, 3, w - 6, h - 6, 18); g.fill();
  g.strokeStyle = "#CFC7B8"; g.lineWidth = 5; g.stroke();
}

/* 두 줄짜리 이름표: 위 = 이름(중간 굵기), 아래 = 개수(굵게).
   0 이면 빨간 글씨로 품절. */
function paintNameCount(s, name, n) {
  const F1 = "700 34px " + FONT, F2 = "900 46px " + FONT;
  const sold = !(n > 0);
  const line2 = sold ? "품절" : n + "개";
  s.userData.paint(
    (g) => {
      g.font = F1; const w1 = g.measureText(name).width;
      g.font = F2; const w2 = g.measureText(line2).width;
      return { w: Math.ceil(Math.max(w1, w2)) + PAD_X * 2,
               h: 34 + 10 + 46 + PAD_Y * 2 };
    },
    (g, w, h) => {
      cardBg(g, w, h);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = "#6E645B"; g.font = F1;
      g.fillText(name, w / 2, PAD_Y + 17);
      g.fillStyle = sold ? "#D1402A" : "#2B241F"; g.font = F2;
      g.fillText(line2, w / 2, PAD_Y + 34 + 10 + 23);
    });
}

/* 한 줄 + 가로 막대(게이지). band 를 주면 적정 구간을 밝게. */
function paintBar(s, text, v, color, band) {
  const F = "800 34px " + FONT;
  s.userData.paint(
    (g) => {
      g.font = F;
      const tw = text ? g.measureText(text).width : 0;
      return { w: Math.ceil(Math.max(tw, 220)) + PAD_X * 2,
               h: (text ? 34 + 10 : 0) + 30 + PAD_Y * 2 };
    },
    (g, w, h) => {
      cardBg(g, w, h);
      let y = PAD_Y;
      if (text) {
        g.textAlign = "center"; g.textBaseline = "middle";
        g.fillStyle = "#6E645B"; g.font = F;
        g.fillText(text, w / 2, y + 17);
        y += 34 + 10;
      }
      const bx = PAD_X, bw = w - PAD_X * 2;
      g.fillStyle = "#E4DED2";
      g.beginPath(); g.roundRect(bx, y, bw, 30, 15); g.fill();
      if (band) {
        g.fillStyle = "rgba(60,50,42,.16)";
        g.beginPath();
        g.roundRect(bx + bw * band[0], y, bw * (band[1] - band[0]), 30, 15); g.fill();
      }
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(bx, y, Math.max(14, bw * Math.max(0, Math.min(1, v))), 30, 15); g.fill();
    });
}

/* 별 다섯 — 기호 문자가 아니라 도형으로 */
function paintStars(s, n) {
  s.userData.paint(
    () => ({ w: 5 * 52 + PAD_X * 2, h: 52 + PAD_Y * 2 }),
    (g, w, h) => {
      cardBg(g, w, h);
      for (let k = 0; k < 5; k++) {
        const cx = PAD_X + 26 + k * 52, cy = h / 2, r = 22;
        g.beginPath();
        for (let p = 0; p < 10; p++) {
          const a = -Math.PI / 2 + p * Math.PI / 5;
          const rr = p % 2 ? r * 0.46 : r;
          const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
          if (p) g.lineTo(px, py); else g.moveTo(px, py);
        }
        g.closePath();
        g.fillStyle = k < n ? "#F0B23C" : "#E4DED2";
        g.fill();
      }
    });
}

/* 글자 한 줄만 */
function paintText(s, text, color, size) {
  const F = "900 " + (size || 42) + "px " + FONT;
  s.userData.paint(
    (g) => { g.font = F; return { w: Math.ceil(g.measureText(text).width) + PAD_X * 2,
                                  h: (size || 42) + PAD_Y * 2 }; },
    (g, w, h) => {
      cardBg(g, w, h);
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = color || "#2B241F"; g.font = F;
      g.fillText(text, w / 2, h / 2);
    });
}

/* 매 프레임 판을 손본다.
   ---------------------------------------------------------------
   1) 화면에서 늘 같은 크기로 보이게 거리에 비례해 키운다.
      이게 없으면 냉장고 앞 30cm 에서 이름표 하나가 화면을 덮고,
      양옆으로 벌어져 글자가 가장자리에서 잘린다. 가까이 갈수록
      글자가 커져야 할 이유도 없다 — 읽으라고 띄운 판이다.
   2) 그래도 가장자리에 걸리면 안쪽으로 민다.
   3) fade 미터를 넘으면 서서히 사라진다.
   --------------------------------------------------------------- */
const PXF = 0.00044;          /* 캔버스 1px 이 차지할 화면 높이 비율 */
const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _r = new THREE.Vector3(),
      _s = new THREE.Vector3(), _u = new THREE.Vector3();
function facePanels(camera) {
  _r.set(1, 0, 0).applyQuaternion(camera.quaternion);
  _u.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const tanHalf = Math.tan(camera.fov * Math.PI / 360);
  for (const s of panels) {
    if (!s.visible) continue;
    s.getWorldPosition(_p);
    const d = _p.distanceTo(camera.position);
    const fade = s.userData.fade;
    const a = fade <= 0 ? 1 : Math.max(0, Math.min(1, (fade + 0.7 - d) / 0.7));
    s.material.opacity = a * s.userData.base;
    if (a <= 0.01) { s.center.set(0.5, 0.5); continue; }

    const k = 2 * Math.max(0.25, d) * tanHalf * PXF;
    const cw = s.userData.cw || 1, ch = s.userData.ch || 1;
    s.scale.set(cw * k, ch * k, 1);

    _q.copy(_p).project(camera);
    if (_q.z > 1) { s.center.set(0.5, 0.5); continue; }   /* 등 뒤 */
    _s.copy(_p).addScaledVector(_r, s.scale.x / 2).project(camera);
    const half = Math.abs(_s.x - _q.x);
    let shift = 0;
    if (_q.x - half < -0.97) shift = -0.97 - (_q.x - half);
    else if (_q.x + half > 0.97) shift = 0.97 - (_q.x + half);
    const f = half > 0.0001 ? shift / (2 * half) : 0;
    /* 제 폭만큼 밀어도 모자라면 가리키는 물체가 화면 밖이라는 뜻이다.
       거기서 더 끌어오면 엉뚱한 자리에 붙은 판이 되므로 그냥 숨긴다. */
    if (Math.abs(f) > 1) { s.material.opacity = 0; s.center.set(0.5, 0.5); continue; }
    /* 세로로도 — 위쪽 HUD 띠(메뉴·시계·레시피)를 침범하지 않게 */
    const _t = _p.clone().addScaledVector(_u, s.scale.y / 2).project(camera);
    const halfY = Math.abs(_t.y - _q.y);
    let sy = 0;
    if (_q.y + halfY > 0.66) sy = 0.66 - (_q.y + halfY);
    else if (_q.y - halfY < -0.95) sy = -0.95 - (_q.y - halfY);
    const fy = halfY > 0.0001 ? Math.max(-1, Math.min(1, sy / (2 * halfY))) : 0;
    s.center.set(0.5 - f, 0.5 - fy);
  }
}

function box(w, h, d, color) {
  return new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color: color })
  );
}

/* 벽에 붙이는 간판 — 판이 아니라 그냥 평면이다 */
function wallSign(text, width, x, y, z, ry) {
  const c = document.createElement("canvas");
  const g0 = c.getContext("2d");
  g0.font = "900 54px " + FONT;
  c.width = Math.ceil(g0.measureText(text).width) + 72;
  c.height = 116;
  const g = c.getContext("2d");
  g.fillStyle = "#2B241F";
  g.beginPath(); g.roundRect(0, 0, c.width, c.height, 20); g.fill();
  g.fillStyle = "#FFF8EC";
  g.font = "900 54px " + FONT;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width * c.height / c.width),
    new THREE.MeshBasicMaterial({ map: t, transparent: true })
  );
  m.position.set(x, y, z);
  m.rotation.y = ry || 0;
  return m;
}

/* 바닥에 눕혀 놓는 그림 한 장 */
function flat(key) {
  const a = ASSET_MAP[key];
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(a.size, a.size),
    new THREE.MeshBasicMaterial({
      map: tex(a.img), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide,
    })
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

export function buildWorld() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xDCE6EC);
  scene.fog = new THREE.Fog(0xDCE6EC, 9, 18);

  const pickables = [];
  const put = (mesh, focus) => { mesh.userData.focus = focus; pickables.push(mesh); };

  /* --- 빛 : 밝은 실내. 그림자 맵은 한 장만. --- */
  scene.add(new THREE.HemisphereLight(0xffffff, 0xBFB6A6, 2.0));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(2.5, 6, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -6; sun.shadow.camera.right = 6;
  sun.shadow.camera.top = 6; sun.shadow.camera.bottom = -6;
  sun.shadow.camera.far = 20;
  sun.shadow.bias = -0.0015;
  scene.add(sun);

  /* --- 바닥 : 체크 타일 --- */
  const checkTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = "#D8CDBA"; g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#BFB09A"; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(ROOM.w / 0.8, ROOM.d / 0.8);
    return t;
  })();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM.w, ROOM.d),
    new THREE.MeshLambertMaterial({ color: 0xFFFFFF, map: checkTex })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = ROOM.cz;
  floor.receiveShadow = true;
  scene.add(floor);

  /* --- 천장 : 없으면 세로 화면에서 위쪽이 통째로 하늘이 된다 --- */
  const ceil = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM.w, ROOM.d),
    new THREE.MeshLambertMaterial({ color: 0xF6F3EC })
  );
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, ROOM.h, ROOM.cz);
  scene.add(ceil);
  /* 형광등 두 줄 */
  for (let i = 0; i < 2; i++) {
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.06, 0.22),
      new THREE.MeshBasicMaterial({ color: 0xFFFBEF })
    );
    lamp.position.set(0, ROOM.h - 0.05, ROOM.cz - 1.4 + i * 2.4);
    scene.add(lamp);
  }

  /* --- 벽 : 흰 타일. 민무늬로 두면 가운데가 통째로 빈 벽이 된다 --- */
  const tileTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = "#F4F1EA"; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = "#DED8CC"; g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, 61, 61);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  })();
  const wallMat = new THREE.MeshLambertMaterial({ color: ASSET_MAP.wall.color, map: tileTex });
  const NZ = ROOM.cz - ROOM.d / 2, SZ = ROOM.cz + ROOM.d / 2;
  const walls = [
    [0, ROOM.h / 2, NZ, ROOM.w, ROOM.h, 0.2],
    [0, ROOM.h / 2, SZ, ROOM.w, ROOM.h, 0.2],
    [-ROOM.w / 2, ROOM.h / 2, ROOM.cz, 0.2, ROOM.h, ROOM.d],
    [ROOM.w / 2, ROOM.h / 2, ROOM.cz, 0.2, ROOM.h, ROOM.d],
  ];
  for (const w of walls) {
    const mat = wallMat.clone();
    mat.map = tileTex.clone();
    mat.map.needsUpdate = true;
    /* 타일 한 장이 40cm 쯤 되게 */
    mat.map.repeat.set(Math.max(w[3], w[5]) / 0.4, w[4] / 0.4);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w[3], w[4], w[5]), mat);
    m.position.set(w[0], w[1], w[2]);
    m.receiveShadow = true;
    scene.add(m);
  }
  /* 허리 높이 아래는 색 타일 — 민무늬 흰 벽만 두면 높이가 안 읽힌다 */
  {
    const wain = new THREE.MeshLambertMaterial({ color: 0x9DB4B0 });
    const band = (w, d, x, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.95, d), wain);
      m.position.set(x, 0.475, z);
      m.receiveShadow = true;
      scene.add(m);
    };
    band(ROOM.w, 0.06, 0, NZ + 0.11);
    band(ROOM.w, 0.06, 0, SZ - 0.11);
    band(0.06, ROOM.d, -ROOM.w / 2 + 0.11, ROOM.cz);
    band(0.06, ROOM.d, ROOM.w / 2 - 0.11, ROOM.cz);
    /* 마감 몰딩 */
    const trim = new THREE.MeshLambertMaterial({ color: 0x7E9490 });
    for (const [w, d, x, z] of [
      [ROOM.w, 0.08, 0, NZ + 0.12], [ROOM.w, 0.08, 0, SZ - 0.12],
      [0.08, ROOM.d, -ROOM.w / 2 + 0.12, ROOM.cz], [0.08, ROOM.d, ROOM.w / 2 - 0.12, ROOM.cz]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), trim);
      m.position.set(x, 0.96, z);
      scene.add(m);
    }
  }

  /* 가게 이름 — 벽에 붙은 간판이라 떠다니는 판이 아니다.
     카메라를 따라 돌지도, 멀어진다고 사라지지도 않는다. */
  scene.add(wallSign("꼬직토스트", 1.3, -2.5, 2.42, NZ + 0.16, 0));

  /* --- 메뉴판 : 주문 세 가지 --- */
  {
    const c = document.createElement("canvas");
    c.width = 420; c.height = 300;
    const g = c.getContext("2d");
    g.fillStyle = "#2B241F";
    g.beginPath(); g.roundRect(0, 0, c.width, c.height, 16); g.fill();
    g.fillStyle = "#FFF8EC";
    g.font = "900 40px " + FONT;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("메뉴", c.width / 2, 44);
    g.strokeStyle = "#6E645B"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(40, 72); g.lineTo(c.width - 40, 72); g.stroke();
    g.textAlign = "left";
    ORDERS.forEach((o, i) => {
      g.fillStyle = "#FFF8EC"; g.font = "800 36px " + FONT;
      g.fillText(o.name, 44, 120 + i * 62);
      g.fillStyle = "#B8AE9E"; g.font = "600 24px " + FONT;
      g.fillText(o.grill.concat(o.direct).map(k => ING[k].name).join(" · "), 190, 122 + i * 62);
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 1.1 * 300 / 420),
      new THREE.MeshBasicMaterial({ map: t })
    );
    m.position.set(-2.6, 1.55, NZ + 0.16);
    scene.add(m);
  }

  /* --- 벽시계 : 게임 시계와 같은 시각 --- */
  const clock = (() => {
    const g = new THREE.Group();
    g.position.set(0.1, 2.3, NZ + 0.17);
    const face = box(0.44, 0.44, 0.05, 0xFFF8EC);
    g.add(face);
    const rim = box(0.5, 0.5, 0.035, 0x2B241F);
    rim.position.z = -0.012;
    g.add(rim);
    for (let i = 0; i < 12; i++) {
      const tick = box(0.018, 0.04, 0.012, 0x6E645B);
      const a = i / 12 * Math.PI * 2;
      tick.position.set(Math.sin(a) * 0.18, Math.cos(a) * 0.18, 0.027);
      tick.rotation.z = -a;
      g.add(tick);
    }
    const hour = box(0.022, 0.12, 0.012, 0x2B241F);
    const hourPivot = new THREE.Group();
    hour.position.y = 0.06; hourPivot.add(hour);
    hourPivot.position.z = 0.03; g.add(hourPivot);
    const min = box(0.016, 0.17, 0.012, 0x4A433C);
    const minPivot = new THREE.Group();
    min.position.y = 0.085; minPivot.add(min);
    minPivot.position.z = 0.034; g.add(minPivot);
    scene.add(g);
    return { hourPivot, minPivot };
  })();

  /* --- 철판 위 환기 후드와 덕트 --- */
  {
    const G = STATIONS.griddle;
    const hood = box(G.w + 0.4, 0.35, G.d + 0.5, 0xB7C0C6);
    hood.position.set(G.cx, 2.2, G.cz + 0.1);
    hood.castShadow = true;
    scene.add(hood);
    const lip = box(G.w + 0.6, 0.1, G.d + 0.7, 0xA2ABB1);
    lip.position.set(G.cx, 2.0, G.cz + 0.1);
    scene.add(lip);
    const duct = box(0.5, 0.45, 0.5, 0x9AA3A9);
    duct.position.set(G.cx, 2.58, G.cz + 0.1);
    scene.add(duct);
    /* 후드 안쪽 조명 */
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(G.w - 0.2, 0.03, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xFFF3D6 })
    );
    hl.position.set(G.cx, 2.02, G.cz + 0.1);
    scene.add(hl);
  }

  /* 김 · 찬 김에 함께 쓰는 동그란 번짐 */
  const steamTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const rg = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    rg.addColorStop(0, "rgba(255,255,255,.55)");
    rg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();

  /* --- 가구 --- */
  const furn = {};
  for (const id of Object.keys(STATIONS)) {
    if (id === "fridge" || id === "shelf") continue;   /* 따로 짓는다 */
    const st = STATIONS[id];
    const m = box(st.w, st.h, st.d, ASSET_MAP[id] ? ASSET_MAP[id].color : 0xBBBBBB);
    m.position.set(st.cx, st.h / 2, st.cz);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    furn[id] = m;
    /* 냉장고·선반·철판은 칸마다 따로 집고, 카운터는 가구일 뿐이다.
       카운터를 집는 자리로 두면 그 너머의 손님을 조준할 수 없다. */
    if (id !== "shelf" && id !== "griddle" && id !== "counter")
      put(m, { station: id });
  }

  /* ==========================================================
     업소용 냉장고
     ==========================================================
     앞면이 뚫린 껍데기 + 문 두 짝. 문을 열면 선반 세 단과 내부
     조명이 보이고, 재료가 개수만큼 쌓여 있다. 그림판이 아니라
     두께가 있는 물체고, 받은 그림은 그 윗면에 입힌다.
     ========================================================== */
  const fridge = (() => {
    const st = STATIONS.fridge;
    const g = new THREE.Group();
    g.position.set(st.cx, 0, st.cz);
    scene.add(g);

    const W = st.w, H = st.h, D = st.d;
    const SKIN = 0xD3D9DD, EDGE = 0xA9B2B8;
    const panel = (w, h, d, x, y, z, c) => {
      const m = box(w, h, d, c === undefined ? SKIN : c);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
      return m;
    };
    /* 앞이 뚫린 껍데기 */
    panel(W, H, 0.06, 0, H / 2, -D / 2 + 0.03, 0x9AA3A9);       /* 뒤 */
    panel(0.07, H, D, -W / 2 + 0.035, H / 2, 0);                /* 좌 */
    panel(0.07, H, D, W / 2 - 0.035, H / 2, 0);                 /* 우 */
    panel(W, 0.08, D, 0, H - 0.04, 0);                          /* 위 */
    panel(W, 0.12, D, 0, 0.06, 0, EDGE);                        /* 아래 */
    /* 아래 통풍구 */
    for (let i = 0; i < 3; i++)
      panel(W - 0.3, 0.02, 0.03, 0, 0.055 + i * 0.035, D / 2 - 0.015, 0x6E767C);
    /* 안쪽 벽 — 밝게 칠해 조명이 켜진 것처럼 */
    const inner = new THREE.Mesh(
      new THREE.BoxGeometry(W - 0.16, H - 0.26, D - 0.12),
      new THREE.MeshBasicMaterial({ color: 0xDCE8EC, side: THREE.BackSide })
    );
    inner.position.set(0, H / 2 - 0.02, 0);
    g.add(inner);
    /* 내부 조명 띠 */
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(W - 0.4, 0.035, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xFFFDF2 })
    );
    lamp.position.set(0, H - 0.14, -0.05);
    g.add(lamp);

    /* 선반 세 단 */
    const SHELF_Y = [0.5, 0.98, 1.46];
    for (const y of SHELF_Y) {
      const sh = box(W - 0.2, 0.035, D - 0.16, 0xB7C0C6);
      sh.position.set(0, y, 0);
      sh.receiveShadow = true;
      g.add(sh);
    }

    /* 문 두 짝 — 바깥쪽 모서리에 경첩 */
    const doors = [-1, 1].map((side) => {
      const hinge = new THREE.Group();
      hinge.position.set(side * (W / 2 - 0.05), H / 2 + 0.02, D / 2 - 0.02);
      g.add(hinge);
      /* 두 짝이 가운데서 조금 겹치게 — 틈이 있으면 그 사이로
         조준선이 빠져나가 문을 못 집는다 */
      const leaf = box(W / 2 - 0.01, H - 0.2, 0.06, SKIN);
      leaf.position.set(-side * (W / 4 - 0.025), 0, 0.03);
      leaf.castShadow = true;
      hinge.add(leaf);
      /* 고무 패킹 */
      const gasket = box(W / 2 - 0.05, H - 0.26, 0.012, 0x4A5257);
      gasket.position.set(-side * (W / 4 - 0.025), 0, -0.005);
      hinge.add(gasket);
      /* 손잡이 */
      const bar = box(0.045, H * 0.5, 0.045, 0x8F979D);
      bar.position.set(-side * (W / 2 - 0.16), 0, 0.08);
      hinge.add(bar);
      for (const dy of [-1, 1]) {
        const stub = box(0.04, 0.04, 0.06, 0x8F979D);
        stub.position.set(-side * (W / 2 - 0.16), dy * H * 0.22, 0.045);
        hinge.add(stub);
      }
      /* 눌린 패널과 가로 띠 — 없으면 가까이서 그냥 회색 판이다 */
      const inset = box(W / 2 - 0.18, H - 0.42, 0.012, 0xC2C9CE);
      inset.position.set(-side * (W / 4 - 0.025), 0, 0.067);
      hinge.add(inset);
      const trim = box(W / 2 - 0.1, 0.03, 0.018, 0x9AA3A9);
      trim.position.set(-side * (W / 4 - 0.025), H * 0.22, 0.07);
      hinge.add(trim);
      put(leaf, { station: "door", open: false });
      return hinge;
    });

    /* 찬 김 — 열 때 잠깐 */
    const chill = [];
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: steamTex, transparent: true, opacity: 0, depthWrite: false, color: 0xDCEAF2,
      }));
      s.scale.set(0.4, 0.4, 1);
      g.add(s);
      chill.push(s);
    }

    let open = 0, want = 0, chillT = 0;
    return {
      group: g, doors, shelfY: SHELF_Y,
      get isOpen() { return open > 0.5; },
      toggle() { want = want > 0.5 ? 0 : 1; if (want) chillT = 1; },
      close() { want = 0; },
      step(dt, camPos) {
        /* 3m 넘게 떨어지면 저절로 닫힌다 */
        if (camPos && Math.hypot(camPos.x - st.cx, camPos.z - st.cz) > 3) want = 0;
        const k = 1 - Math.exp(-dt / 0.3 * 3);
        open += (want - open) * k;
        doors[0].rotation.y = open * 1.9;
        doors[1].rotation.y = -open * 1.9;
        for (const m of pickables)
          if (m.userData.focus && m.userData.focus.station === "door")
            m.userData.focus.open = open > 0.5;
        if (chillT > 0) {
          chillT = Math.max(0, chillT - dt / 1.1);
          chill.forEach((s, i) => {
            const t = Math.max(0, Math.min(1, chillT * 1.3 - i * 0.12));
            s.material.opacity = t * 0.5 * open;
            s.position.set(-0.5 + i * 0.25, 0.35 + (1 - chillT) * 0.5, D / 2 + 0.1);
            s.scale.setScalar(0.3 + (1 - chillT) * 0.45);
          });
        } else for (const s of chill) s.material.opacity = 0;
      },
    };
  })();
  furn.fridge = fridge.group;

  /* --- 3단 선반 : 통짜 상자가 아니라 널빤지 세 장 --- */
  {
    const st = STATIONS.shelf;
    const WOOD = ASSET_MAP.shelf ? ASSET_MAP.shelf.color : 0xC9A97C;
    const g = new THREE.Group();
    g.position.set(st.cx, 0, st.cz);
    scene.add(g);
    for (const sx of [-1, 1]) {
      const side = box(0.06, st.h, st.d, WOOD);
      side.position.set(sx * (st.w / 2 - 0.03), st.h / 2, 0);
      side.castShadow = true;
      g.add(side);
    }
    for (const y of st.tiers) {
      const board = box(st.w, 0.05, st.d, WOOD);
      board.position.set(0, y, 0);
      board.receiveShadow = true;
      g.add(board);
    }
    const back = box(st.w, st.h, 0.04, 0xB08A5A);
    back.position.set(0, st.h / 2, -st.d / 2 + 0.02);
    g.add(back);
    furn.shelf = g;
  }
  /* ==========================================================
     철판 — 검은 철판 면에 스테인리스 테두리, 앞에 불 조절 손잡이,
     그 아래 기름받이. 옆에는 뒤집개 걸이.
     ========================================================== */
  const knobs = [];
  {
    const G = STATIONS.griddle;
    const STEEL = 0xC2C8CC;
    /* 달궈진 쇠 */
    const plate = box(G.w - 0.14, 0.05, G.d - 0.14, 0x332E29);
    plate.position.set(G.cx, G.h + 0.015, G.cz);
    plate.receiveShadow = true;
    scene.add(plate);
    /* 스테인리스 테두리 네 줄 */
    const rim = (w, d, x, z) => {
      const m = box(w, 0.07, d, STEEL);
      m.position.set(x, G.h + 0.025, z);
      m.castShadow = true;
      scene.add(m);
    };
    rim(G.w, 0.07, G.cx, G.cz - G.d / 2 + 0.035);
    rim(G.w, 0.07, G.cx, G.cz + G.d / 2 - 0.035);
    rim(0.07, G.d, G.cx - G.w / 2 + 0.035, G.cz);
    rim(0.07, G.d, G.cx + G.w / 2 - 0.035, G.cz);
    /* 앞면 조작판 + 불 조절 손잡이 셋 */
    const face = box(G.w - 0.1, 0.2, 0.05, STEEL);
    face.position.set(G.cx, G.h - 0.16, G.cz + G.d / 2 + 0.02);
    scene.add(face);
    for (let i = 0; i < 3; i++) {
      const k = new THREE.Group();
      k.position.set(G.cx - 0.55 + i * 0.55, G.h - 0.16, G.cz + G.d / 2 + 0.06);
      const body = box(0.085, 0.085, 0.05, 0x5A6066);
      k.add(body);
      const mark = box(0.012, 0.038, 0.055, 0xE2603C);
      mark.position.y = 0.022;
      k.add(mark);
      scene.add(k);
      knobs.push(k);
    }
    /* 기름받이 */
    const tray = box(G.w - 0.5, 0.05, 0.14, 0x8E959A);
    tray.position.set(G.cx, G.h - 0.33, G.cz + G.d / 2 + 0.06);
    scene.add(tray);
    const oil = box(G.w - 0.56, 0.015, 0.1, 0x6B5A3C);
    oil.position.set(G.cx, G.h - 0.31, G.cz + G.d / 2 + 0.06);
    scene.add(oil);

    /* 뒤집개 걸이 — 철판 왼쪽 벽 */
    const rail = box(0.03, 0.03, 0.5, 0x8E959A);
    rail.position.set(G.cx - G.w / 2 - 0.06, G.h + 0.5, G.cz);
    scene.add(rail);
    const handle = box(0.035, 0.26, 0.035, 0x4A433C);
    handle.position.set(G.cx - G.w / 2 - 0.06, G.h + 0.36, G.cz - 0.1);
    scene.add(handle);
    const blade = box(0.11, 0.015, 0.16, STEEL);
    blade.position.set(G.cx - G.w / 2 - 0.06, G.h + 0.24, G.cz - 0.03);
    scene.add(blade);
  }

  /* 탄 것에서 나는 검은 연기 */
  const smoke = [];
  {
    const mat = new THREE.SpriteMaterial({
      map: steamTex, transparent: true, opacity: 0, depthWrite: false, color: 0x3A322C,
    });
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Sprite(mat.clone());
      s.scale.set(0.5, 0.5, 1);
      s.userData.t = i / 12;
      scene.add(s);
      smoke.push(s);
    }
  }

  /* ==========================================================
     재료 — 그림판이 아니라 쌓여 있는 물체
     ==========================================================
     두께가 있는 덩어리를 쌓고, 받은 그림은 그 윗면에 입힌다.
     빵은 두꺼운 식빵 덩어리, 계란은 판에 담긴 모양, 햄·치즈·
     양배추는 겹쳐 쌓은 얇은 판이다. 집을 때마다 한 켜씩 준다.
     ========================================================== */
  /* 눈에 보이게 쌓는 최대 켜. 선반 사이가 48cm 뿐이라 두꺼운 것은
     적게 쌓는다 — 안 그러면 윗선반을 뚫고 올라간다.
     실제 남은 개수는 이름표가 말한다. */
  const SHAPE = {
    bread:   { w: 0.26, h: 0.11, d: 0.22, gap: 0.115, tray: false, max: 3, shelf: 0.98 },
    egg:     { w: 0.3,  h: 0.05, d: 0.22, gap: 0.055, tray: true,  max: 4, shelf: 1.46 },
    ham:     { w: 0.24, h: 0.03, d: 0.2,  gap: 0.033, tray: true,  max: 5 },
    cheese:  { w: 0.22, h: 0.025, d: 0.2, gap: 0.028, tray: true,  max: 5 },
    cabbage: { w: 0.26, h: 0.07, d: 0.22, gap: 0.075, tray: true,  max: 4 },
  };

  const binLabels = {}, binStacks = {};
  for (const b of BINS) {
    const st = STATIONS[b.at];
    const sp = SHAPE[b.ing];
    const inFridge = b.at === "fridge";
    const n = BINS.filter(x => x.at === b.at).length;
    /* 가로로 좁고 세로로 깊은 대라면 깊이 방향으로 늘어놓는다.
       선반을 좁히고도 가로로 세 칸을 늘어놓으면 서로 겹친다. */
    const alongZ = st.d > st.w;
    const span = (alongZ ? st.d : st.w) - 0.34;
    const off = -span / 2 + span / n * (b.i + 0.5);
    /* 냉장고는 선반 위, 나머지는 상판 위 */
    const baseY = (inFridge ? sp.shelf : (st.tiers ? st.tiers[b.i] : st.h)) + 0.02;
    const gx = inFridge ? st.cx + (b.i === 0 ? -0.32 : 0.32)
      : (st.tiers || alongZ ? st.cx : st.cx + off);
    const gz = inFridge ? st.cz : (st.tiers ? st.cz : (alongZ ? st.cz + off : st.cz + 0.06));

    const grp = new THREE.Group();
    grp.position.set(gx, baseY, gz);
    scene.add(grp);

    /* 담는 트레이 */
    if (sp.tray) {
      const tray = box(sp.w + 0.06, 0.025, sp.d + 0.06, 0xB9C2C7);
      tray.position.y = 0.012;
      tray.receiveShadow = true;
      grp.add(tray);
    }

    const a = ASSET_MAP[b.ing];
    const layers = [];
    for (let k = 0; k < sp.max; k++) {
      const m = box(sp.w, sp.h, sp.d, ING[b.ing].color);
      m.position.y = 0.03 + k * sp.gap + sp.h / 2;
      m.castShadow = true;
      grp.add(m);
      /* 받은 그림을 덩어리의 윗면과 앞면에. 눈높이보다 낮은 선반은
         윗면이 거의 안 보여서, 앞면이 없으면 그냥 색 상자가 된다. */
      if (a && a.img) {
        const mat = new THREE.MeshBasicMaterial({
          map: tex(a.img), transparent: true, alphaTest: 0.5,
        });
        const top = new THREE.Mesh(
          new THREE.PlaneGeometry(sp.w * 0.96, sp.d * 0.96), mat);
        top.rotation.x = -Math.PI / 2;
        top.position.y = sp.h / 2 + 0.002;
        m.add(top);
        if (sp.h > 0.05) {
          const front = new THREE.Mesh(
            new THREE.PlaneGeometry(sp.w * 0.96, sp.h * 0.92), mat);
          front.position.z = sp.d / 2 + 0.002;
          m.add(front);
        }
      }
      layers.push(m);
    }

    /* 집는 자리 — 쌓인 덩어리를 감싸되, 옆 칸과 겹치면 안 된다.
       겹치면 햄을 겨눠도 치즈가 집힌다. */
    const pitch = span / n - 0.03;
    const hw = alongZ ? sp.w + 0.1 : Math.min(sp.w + 0.1, pitch);
    const hd = alongZ ? Math.min(sp.d + 0.1, pitch) : sp.d + 0.1;
    const hit = box(hw, sp.max * sp.gap + 0.1, hd, 0xffffff);
    hit.material.visible = false;
    hit.position.y = 0.03 + sp.max * sp.gap / 2;
    grp.add(hit);
    put(hit, { station: b.at, ing: b.ing });

    const lab = makePanel({ fade: 2.5 });
    paintNameCount(lab, ING[b.ing].name, CONFIG.stock0);
    lab.userData.last = -1;
    lab.position.set(0, 0.1 + sp.max * sp.gap + 0.2 + (b.i % 2) * 0.12, 0);
    grp.add(lab);
    binLabels[b.ing] = lab;
    binStacks[b.ing] = layers;
  }

  /* --- 철판 3칸 --- */
  const slotG = [];
  for (let i = 0; i < GRIDDLE_SLOTS.length; i++) {
    const p = GRIDDLE_SLOTS[i];
    const pad = box(0.5, 0.02, 0.5, 0x2F2A25);
    pad.position.set(p.x, STATIONS.griddle.h + 0.045, p.z);
    scene.add(pad);
    put(pad, { station: "griddle", slot: i });
    /* 어느 칸인지 보이게 테두리를 긋는다 — 검은 철판 위의
       검은 네모는 가까이 가도 구분이 안 된다 */
    const ring = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.5, 0.5)),
      new THREE.LineBasicMaterial({ color: 0x8A7F72 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(p.x, STATIONS.griddle.h + 0.06, p.z);
    scene.add(ring);

    const g = new THREE.Group();
    g.position.set(p.x, STATIONS.griddle.h + 0.07, p.z);
    scene.add(g);

    const art = {};
    for (const k of Object.keys(ING)) {
      if (!ING[k].grill) continue;
      const m = flat(k);
      m.visible = false;
      g.add(m);
      art[k] = m;
    }
    const gauge = makePanel({ fade: 2.5 });
    gauge.userData.show = (v, state) => {
      if (state === "raw")
        paintBar(gauge, null, v,
          v >= CONFIG.goldFrom && v <= CONFIG.goldTo ? "#5FA86E" : "#F0B23C",
          [CONFIG.goldFrom, CONFIG.goldTo]);
      else
        paintText(gauge,
          state === "burnt" ? "탔다" : (state === "cooked" ? "잘 구움" : "덜 익음"),
          state === "burnt" ? "#D1402A" : (state === "cooked" ? "#2E7D52" : "#9A8A4A"), 38);
    };
    gauge.userData.show(0, "raw");
    gauge.position.set(p.x, STATIONS.griddle.h + 0.5, p.z);
    gauge.visible = false;
    scene.add(gauge);

    slotG.push({ group: g, art: art, gauge: gauge, key: null, shown: null });
  }

  /* 철판 위의 김 */
  const steam = [];
  const steamMat = new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0.3, depthWrite: false });
  for (let i = 0; i < 10; i++) {
    const s = new THREE.Sprite(steamMat.clone());
    s.scale.set(0.6, 0.6, 1);
    s.userData.t = Math.random();
    s.userData.x = STATIONS.griddle.cx + (Math.random() - 0.5) * STATIONS.griddle.w * 0.8;
    s.userData.z = STATIONS.griddle.cz + (Math.random() - 0.5) * 0.6;
    scene.add(s);
    steam.push(s);
  }

  /* --- 소스 펌프 둘 : 케첩과 달콤 소스. 누르면 머리가 들어갔다 나온다 --- */
  const pumps = [];
  for (let i = 0; i < 2; i++) {
    const g = new THREE.Group();
    g.position.set(STATIONS.sauce.cx, STATIONS.sauce.h, STATIONS.sauce.cz - 0.3 + i * 0.6);
    scene.add(g);
    const body = box(0.16, 0.3, 0.16, i ? 0xE0A23C : 0xD2432F);
    body.position.y = 0.15;
    body.castShadow = true;
    g.add(body);
    const head = box(0.1, 0.07, 0.1, 0x6E645B);
    head.position.y = 0.335;
    g.add(head);
    const nose = box(0.05, 0.04, 0.12, 0x6E645B);
    nose.position.set(0, 0.315, 0.1);
    g.add(nose);
    pumps.push(head);
  }
  /* 포장대 위 소품 — 포장지 뭉치와 쟁반 */
  {
    const P = STATIONS.pack;
    const roll = box(0.2, 0.16, 0.2, 0xF2EFE6);
    roll.position.set(P.cx, P.h + 0.08, P.cz - 0.5);
    roll.castShadow = true;
    scene.add(roll);
    const band = box(0.205, 0.03, 0.205, 0xE2603C);
    band.position.set(P.cx, P.h + 0.12, P.cz - 0.5);
    scene.add(band);
    const tray = box(0.38, 0.03, 0.28, 0xB9C2C7);
    tray.position.set(P.cx, P.h + 0.015, P.cz + 0.48);
    tray.receiveShadow = true;
    scene.add(tray);
  }
  /* 철판 옆 버터 접시 — 받은 그림을 소품으로 */
  const butter = flat("butter");
  butter.position.set(STATIONS.griddle.cx - STATIONS.griddle.w / 2 + 0.2,
    STATIONS.griddle.h + 0.07, STATIONS.griddle.cz + 0.38);
  scene.add(butter);

  /* --- 포장대 위에 쌓이는 것 --- */
  const packG = new THREE.Group();
  packG.position.set(STATIONS.pack.cx, STATIONS.pack.h + 0.02, STATIONS.pack.cz);
  scene.add(packG);
  const packArt = {};
  for (const k of Object.keys(ING)) {
    const m = flat(k);
    m.visible = false;
    packG.add(m);
    packArt[k] = m;
  }
  const packTop = flat("bread"); packTop.visible = false; packG.add(packTop);
  const packSauce = flat("sauceMark"); packSauce.visible = false; packG.add(packSauce);
  const packWrap = box(0.4, 0.14, 0.34, 0xF2EFE6);
  packWrap.visible = false; packWrap.position.y = 0.1; packG.add(packWrap);

  const packGauge = makePanel({ fade: 2.5 });
  packGauge.userData.show = (v) => paintBar(packGauge, "소스", v,
    v >= CONFIG.sauceFrom && v <= CONFIG.sauceTo ? "#5FA86E" : "#D2432F",
    [CONFIG.sauceFrom, Math.min(1, CONFIG.sauceTo)]);
  packGauge.userData.show(0);
  packGauge.position.set(STATIONS.pack.cx, STATIONS.pack.h + 0.52, STATIONS.pack.cz);
  packGauge.visible = false;
  scene.add(packGauge);

  /* ==========================================================
     카운터 너머 홀 — 손님이 앉는 자리
     ========================================================== */
  const TABLES = [{ x: -1.6, z: 3.5 }, { x: 1.6, z: 3.5 }];
  const CHAIRS = [];
  {
    const WOOD = 0xB08A5A, DARK = 0x8A6A42;
    for (const t of TABLES) {
      const top = box(0.9, 0.07, 0.9, WOOD);
      top.position.set(t.x, 0.74, t.z);
      top.castShadow = true; top.receiveShadow = true;
      scene.add(top);
      const leg = box(0.1, 0.72, 0.1, DARK);
      leg.position.set(t.x, 0.36, t.z);
      scene.add(leg);
      const foot = box(0.46, 0.05, 0.46, DARK);
      foot.position.set(t.x, 0.03, t.z);
      scene.add(foot);
      /* 의자 둘 — 카운터 쪽과 창 쪽 */
      for (const dz of [-0.75, 0.75]) {
        const seat = box(0.42, 0.06, 0.42, 0xC9A97C);
        seat.position.set(t.x, 0.45, t.z + dz);
        seat.castShadow = true;
        scene.add(seat);
        const back = box(0.42, 0.42, 0.06, 0xC9A97C);
        back.position.set(t.x, 0.68, t.z + dz + (dz > 0 ? 0.18 : -0.18));
        scene.add(back);
        for (const sx of [-0.16, 0.16]) for (const sz of [-0.16, 0.16]) {
          const l = box(0.05, 0.42, 0.05, DARK);
          l.position.set(t.x + sx, 0.21, t.z + dz + sz);
          scene.add(l);
        }
        CHAIRS.push({ x: t.x, z: t.z + dz, face: dz > 0 ? Math.PI : 0 });
      }
    }
    /* 창문과 커튼 — 동쪽 벽 */
    for (let i = 0; i < 2; i++) {
      const z = 2.9 + i * 1.5;
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(1.1, 1.0),
        new THREE.MeshBasicMaterial({ color: 0xCDE6F0 })
      );
      glass.position.set(ROOM.w / 2 - 0.14, 1.6, z);
      glass.rotation.y = -Math.PI / 2;
      scene.add(glass);
      const frame = box(0.05, 1.14, 1.24, 0xF2EFE6);
      frame.position.set(ROOM.w / 2 - 0.13, 1.6, z);
      scene.add(frame);
      const bar = box(0.06, 1.0, 0.04, 0xF2EFE6);
      bar.position.set(ROOM.w / 2 - 0.16, 1.6, z);
      scene.add(bar);
      for (const dz of [-0.52, 0.52]) {
        const cur = box(0.06, 1.2, 0.22, 0xE2603C);
        cur.position.set(ROOM.w / 2 - 0.2, 1.62, z + dz);
        scene.add(cur);
      }
      const rod = box(0.04, 0.04, 1.5, 0x8A6A42);
      rod.position.set(ROOM.w / 2 - 0.2, 2.25, z);
      scene.add(rod);
    }
    /* 출입문 — 남쪽 벽. 손님이 드나든다. */
    const doorFrame = box(1.2, 2.1, 0.08, 0x8A6A42);
    doorFrame.position.set(0, 1.05, SZ - 0.17);
    scene.add(doorFrame);
    const doorGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 1.84),
      new THREE.MeshBasicMaterial({ color: 0xCDE6F0 })
    );
    doorGlass.position.set(0, 1.05, SZ - 0.22);
    doorGlass.rotation.y = Math.PI;
    scene.add(doorGlass);
  }

  /* ==========================================================
     손님
     ==========================================================
     규칙은 kitchen.js 가 그대로 쥐고 있고, 여기서는 그 손님이
     어디에 서 있는지만 그린다. 출입문으로 걸어 들어와 카운터에서
     주문하고, 받아 들면 테이블로 가 앉아 먹고 나간다.

     주는 자리는 카운터 그대로다. 받은 뒤에 앉는 것이라 채점도
     인내심도 건드리지 않는다.
     ========================================================== */
  const DOOR = { x: 0, z: ROOM.cz + ROOM.d / 2 - 0.75 };
  const WALK = 1.25;                  /* m/s */

  /* 집는 자리는 카운터 앞에 고정이다. 가슴 위로 올려 두어야
     조준선이 카운터에 먼저 막히지 않는다. */
  const guestSlots = GUEST_SPOTS.map((p, i) => {
    const hitBox = box(0.7, 1.5, 0.4, 0xffffff);
    hitBox.material.visible = false;
    hitBox.position.set(p.x, 1.25, p.z);
    scene.add(hitBox);
    put(hitBox, { station: "guest", gi: i });
    return { hitBox: hitBox };
  });

  /* 걸어 다니는 몸뚱이는 따로 둔다. 받아 간 손님은 규칙에서
     사라진 뒤에도 테이블까지 걸어가야 하므로 넷까지 쓴다. */
  const guestPool = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    g.visible = false;
    scene.add(g);
    const body = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex(ASSET_MAP.guestA.img), transparent: true, alphaTest: 0.4,
    }));
    body.scale.set(ASSET_MAP.guestA.size, ASSET_MAP.guestA.size, 1);
    body.position.y = ASSET_MAP.guestA.size / 2;
    g.add(body);
    const bubble = makePanel({ fade: 3.6 });
    bubble.userData.show = (pat, stars) => {
      if (stars > 0) paintStars(bubble, stars);
      else paintBar(bubble, "기다리는 중", pat,
        pat > 0.5 ? "#5FA86E" : (pat > 0.25 ? "#E0A23C" : "#D1402A"));
    };
    bubble.userData.show(1, 0);
    bubble.position.y = 1.72;
    g.add(bubble);
    guestPool.push({ group: g, body: body, bubble: bubble, busy: false, key: null });
  }

  const guestVis = new Map();          /* 손님 번호 -> 걸어 다니는 몸 */
  const seatTaken = new Array(CHAIRS.length).fill(false);

  function takeVisual() {
    for (const v of guestPool) if (!v.busy) { v.busy = true; v.group.visible = true; return v; }
    return null;
  }
  function freeVisual(v) {
    v.busy = false; v.group.visible = false; v.key = null;
    if (v.seat !== undefined && v.seat >= 0) seatTaken[v.seat] = false;
    v.seat = -1;
  }
  function freeSeat() {
    /* 카운터를 보고 앉는 자리부터 */
    for (let i = 0; i < CHAIRS.length; i++)
      if (!seatTaken[i] && CHAIRS[i].face !== 0) { seatTaken[i] = true; return i; }
    for (let i = 0; i < CHAIRS.length; i++)
      if (!seatTaken[i]) { seatTaken[i] = true; return i; }
    return -1;
  }

  function setGuestArt(v, who, happy) {
    const want = (who === "A" ? (happy ? "guestAHappy" : "guestA")
                              : (happy ? "guestBHappy" : "guestB"));
    if (v.key === want) return;
    v.key = want;
    v.body.material.map = tex(ASSET_MAP[want].img);
    v.body.material.needsUpdate = true;
    v.body.scale.set(ASSET_MAP[want].size, ASSET_MAP[want].size, 1);
    v.body.position.y = ASSET_MAP[want].size / 2;
  }

  /* 한 걸음. 다 왔으면 true. */
  function stepTo(v, tx, tz, dt) {
    const dx = tx - v.px, dz = tz - v.pz;
    const d = Math.hypot(dx, dz);
    if (d < 0.06) { v.px = tx; v.pz = tz; return true; }
    const s = Math.min(d, WALK * dt);
    v.px += dx / d * s; v.pz += dz / d * s;
    v.bob = (v.bob || 0) + dt * 7;
    return false;
  }

  /* --- 카운터 위 주문서 집게줄 ---
     기다리는 주문이 여기 걸린다. 손님을 등지고 있어도 무엇이
     밀려 있는지 보이고, 비어 있던 남쪽 벽도 채워진다. */
  {
    const c = STATIONS.counter;
    const wire = box(2.6, 0.025, 0.025, 0x8B8177);
    wire.position.set(0.1, 2.12, c.cz + 0.72);
    scene.add(wire);
    for (let i = 0; i < 2; i++) {
      const clip = box(0.07, 0.07, 0.05, 0x6E645B);
      clip.position.set(GUEST_SPOTS[i].x, 2.12, c.cz + 0.72);
      scene.add(clip);
    }
  }
  const slipG = GUEST_SPOTS.map((p, i) => {
    const c = STATIONS.counter;
    /* 주문서는 늘 걸려 있어야 하므로 멀어져도 안 사라진다 */
    const s = makePanel({ fade: 0 });
    s.userData.show = (name, no) => {
      const F1 = "900 44px " + FONT, F2 = "700 28px " + FONT;
      s.userData.paint(
        (g2) => {
          g2.font = F1; const w1 = g2.measureText(name).width;
          g2.font = F2; const w2 = g2.measureText("#" + no).width;
          return { w: Math.ceil(Math.max(w1, w2)) + PAD_X * 2, h: 44 + 8 + 28 + PAD_Y * 2 };
        },
        (g2, w, h) => {
          cardBg(g2, w, h);
          g2.textAlign = "center"; g2.textBaseline = "middle";
          g2.fillStyle = "#2B241F"; g2.font = F1;
          g2.fillText(name, w / 2, PAD_Y + 22);
          g2.fillStyle = "#9A9087"; g2.font = F2;
          g2.fillText("#" + no, w / 2, PAD_Y + 44 + 8 + 14);
        });
    };
    s.userData.show("주문", 0);
    s.position.set(GUEST_SPOTS[i].x, 1.95, c.cz + 0.72);
    s.visible = false;
    scene.add(s);
    return s;
  });

  /* --- 점장 난입 --- */
  const boss = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex(ASSET_MAP.guestA.img), transparent: true, alphaTest: 0.4,
  }));
  boss.scale.set(1.8, 1.8, 1);
  boss.visible = false;
  scene.add(boss);

  /* 내 두 팔은 arms.js 가 따로 가진다 — 벽에 파묻히지 않게
     다른 장면에 담아 맨 마지막에 그린다. */

  /* --- 받은 점수가 물체 위로 떠오른다 --- */
  const popPanel = makePanel({ fade: 0 });
  popPanel.visible = false;
  const popAt = new THREE.Vector3();
  let popT = 0;
  function showScore(n, x, y, z) {
    paintText(popPanel, "+" + n, "#2E7D52", 60);
    popPanel.visible = true;
    popT = 1.5;
    popAt.set(x, y, z);
  }

  /* --- 튜토리얼 바닥 표시 --- */
  const mark = new THREE.Mesh(
    new THREE.RingGeometry(0.34, 0.46, 24),
    new THREE.MeshBasicMaterial({ color: 0xE2603C, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  mark.rotation.x = -Math.PI / 2;
  mark.position.y = 0.01;
  mark.visible = false;
  scene.add(mark);

  /* --- 조준점이 닿은 것을 밝힌다 ---
     wireframe 을 쓰면 삼각형 대각선까지 그려져서 가까이 섰을 때
     화면이 실선으로 뒤덮인다. 모서리 열두 줄만 긋는다. */
  const outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
    new THREE.LineBasicMaterial({ color: 0xFFD75E, transparent: true, opacity: 0.95 })
  );
  outline.visible = false;
  scene.add(outline);

  /* ==========================================================
     매 프레임 — 상태를 보고 보이는 것만 맞춘다
     ========================================================== */
  let tsteam = 0;
  function update(S, dt, focusMesh, camera) {
    tsteam += dt;

    /* 철판 */
    let hot = 0;
    for (let i = 0; i < slotG.length; i++) {
      const sg = slotG[i], sl = S.slots[i];
      if (!sl) {
        if (sg.shown) { for (const k in sg.art) sg.art[k].visible = false; sg.shown = null; }
        sg.gauge.visible = false;
        continue;
      }
      if (sl.state === "raw") hot++;
      if (sg.shown !== sl.key) {
        for (const k in sg.art) sg.art[k].visible = (k === sl.key);
        sg.shown = sl.key;
        sg.drop = 1;                       /* 통 하고 내려앉는다 */
      }
      sg.drop = Math.max(0, (sg.drop || 0) - dt / 0.16);
      sg.group.position.y = STATIONS.griddle.h + 0.07 + sg.drop * sg.drop * 0.14;
      const m = sg.art[sl.key];
      if (m) {
        /* 익을수록 진해지고, 타면 검어진다 */
        const t = sl.state === "burnt" ? 1 : Math.min(1, sl.cook);
        const v = sl.state === "burnt" ? 0.28 : 1 - t * 0.42;
        m.material.color.setRGB(v, v * (sl.state === "burnt" ? 0.85 : 0.97), v * (sl.state === "burnt" ? 0.72 : 0.94));
      }
      sg.gauge.visible = true;
      const sig = sl.state + "|" + (sl.state === "raw" ? Math.round(sl.cook * 40) : 0);
      if (sg.gauge.userData.sig !== sig) {
        sg.gauge.userData.sig = sig;
        sg.gauge.userData.show(sl.cook, sl.state);
      }
    }
    /* 탄 것에서는 검은 연기가 오른다 */
    const burning = [];
    for (let i = 0; i < S.slots.length; i++)
      if (S.slots[i] && S.slots[i].state === "burnt") burning.push(GRIDDLE_SLOTS[i]);
    for (let i = 0; i < smoke.length; i++) {
      const s = smoke[i];
      if (!s.visible) continue;
      if (!burning.length) { s.material.opacity = 0; continue; }
      const p = burning[i % burning.length];
      s.userData.t += dt * 0.5;
      if (s.userData.t > 1) s.userData.t -= 1;
      const t = s.userData.t;
      s.position.set(p.x + Math.sin(t * 6 + i) * 0.12,
        STATIONS.griddle.h + 0.1 + t * 1.3, p.z);
      s.material.opacity = 0.5 * (1 - t) * Math.min(1, t * 6);
      s.scale.setScalar(0.25 + t * 0.9);
    }

    /* 소스 펌프 머리 — 누르면 들어간다 */
    const down = S.pack && S.pack.pouring ? 0.05 : 0;
    for (const h of pumps) h.position.y += (0.335 - down - h.position.y) * Math.min(1, dt * 14);
    /* 불 조절 손잡이 — 굽는 칸 수만큼 돌아간다 */
    for (let i = 0; i < knobs.length; i++) {
      const want = S.slots[i] ? -0.9 : 0;
      knobs[i].rotation.z += (want - knobs[i].rotation.z) * Math.min(1, dt * 6);
    }

    for (const s of steam) {
      if (!s.visible) continue;
      s.userData.t += dt * (0.22 + hot * 0.12);
      if (s.userData.t > 1) {
        s.userData.t = 0;
        s.userData.x = STATIONS.griddle.cx + (Math.random() - 0.5) * STATIONS.griddle.w * 0.8;
      }
      const t = s.userData.t;
      s.position.set(s.userData.x, STATIONS.griddle.h + 0.1 + t * 0.9, s.userData.z);
      s.material.opacity = (hot ? 0.3 : 0.1) * (1 - t);
      s.scale.setScalar(0.4 + t * 0.6);
    }

    /* 남은 개수 — 이름표와 실제로 쌓인 켜가 같이 줄어든다 */
    for (const b of BINS) {
      const lab = binLabels[b.ing], n = S.stock[b.ing];
      if (lab.userData.last !== n) {
        lab.userData.last = n;
        paintNameCount(lab, ING[b.ing].name, n);
        const layers = binStacks[b.ing];
        for (let k = 0; k < layers.length; k++) layers[k].visible = k < n;   /* 집을 때마다 한 켜씩 */
      }
    }
    fridge.step(dt, camera ? camera.position : null);

    /* 벽시계는 게임 시계와 같은 시각을 가리킨다 */
    {
      const done = Math.max(0, Math.min(1, (CONFIG.daySec - S.left) / CONFIG.daySec));
      const hour = CONFIG.clockFrom + (CONFIG.clockTo - CONFIG.clockFrom) * done;
      clock.hourPivot.rotation.z = -(hour % 12) / 12 * Math.PI * 2;
      clock.minPivot.rotation.z = -(hour % 1) * Math.PI * 2;
    }

    /* 포장대 */
    const p = S.pack;
    for (const k in packArt) packArt[k].visible = false;
    packTop.visible = false; packSauce.visible = false; packWrap.visible = false;
    if (p.base) { packArt.bread.visible = true; packArt.bread.position.y = 0.01; }
    if (p.egg) { packArt.egg.visible = true; packArt.egg.position.y = 0.04; }
    p.fills.forEach((f, i) => {
      const m = packArt[f.key];
      if (m) { m.visible = true; m.position.y = 0.07 + i * 0.03; }
    });
    if (p.top) { packTop.visible = true; packTop.position.y = 0.07 + p.fills.length * 0.03 + 0.03; }
    if (p.sauced) { packSauce.visible = true; packSauce.position.y = packTop.position.y + 0.02; }
    packGauge.visible = p.pouring || (p.sauce > 0 && !p.sauced);
    if (packGauge.visible && packGauge.userData.sig !== Math.round(p.sauce * 40)) {
      packGauge.userData.sig = Math.round(p.sauce * 40);
      packGauge.userData.show(p.sauce);
    }

    /* --- 손님 : 걸어 들어오고, 받으면 앉아 먹고, 나간다 --- */
    for (let i = 0; i < guestSlots.length; i++) {
      const g = S.guests.filter(x => x.spot === i && x.state !== "left")[0];
      guestSlots[i].hitBox.userData.focus.gi = g ? S.guests.indexOf(g) : -1;
    }
    /* 새로 들어온 손님에게 몸을 붙인다 */
    for (const g of S.guests) {
      if (g.state === "left" || guestVis.has(g.no)) continue;
      const v = takeVisual();
      if (!v) continue;
      v.phase = "in"; v.px = DOOR.x; v.pz = DOOR.z; v.seat = -1; v.timer = 0;
      v.spot = g.spot; v.who = g.who; v.bob = 0;
      setGuestArt(v, g.who, false);
      guestVis.set(g.no, v);
    }
    /* 걸음과 표정 */
    for (const [no, v] of Array.from(guestVis)) {
      const g = S.guests.filter(x => x.no === no && x.state !== "left")[0];
      if (v.phase === "in" || v.phase === "wait") {
        if (!g) {
          /* 기다리다 그냥 간 손님 — 문으로 돌아 나간다 */
          v.phase = "out";
        } else if (g.state === "served") {
          v.phase = "toTable";
          v.seat = freeSeat();
          setGuestArt(v, g.who, true);
        }
      }
      const sp = GUEST_SPOTS[v.spot];
      if (v.phase === "in") {
        if (stepTo(v, sp.x, sp.z, dt)) v.phase = "wait";
      } else if (v.phase === "wait") {
        v.px = sp.x; v.pz = sp.z;
      } else if (v.phase === "toTable") {
        const c = v.seat >= 0 ? CHAIRS[v.seat] : DOOR;
        if (stepTo(v, c.x, c.z, dt)) { v.phase = "eat"; v.timer = 2.8; }
      } else if (v.phase === "eat") {
        v.timer -= dt;
        if (v.timer <= 0) v.phase = "out";
      } else if (v.phase === "out") {
        if (stepTo(v, DOOR.x, DOOR.z, dt)) { freeVisual(v); guestVis.delete(no); continue; }
      }

      const sitting = v.phase === "eat";
      v.group.position.set(v.px, sitting ? 0.2 : Math.abs(Math.sin(v.bob || 0)) * 0.035, v.pz);
      /* 표정 — 기다릴수록 붉어진다. 얼굴 그림이 둘뿐이라 색으로 보탠다. */
      const pat = g ? Math.max(0, g.patience) : 0;
      const c = v.body.material.color;
      if (g && g.state !== "served" && v.phase !== "eat") {
        if (pat > 0.5) c.setRGB(1, 1, 1);
        else if (pat > 0.25) c.setRGB(1, 0.93, 0.87);
        else c.setRGB(1, 0.78, 0.72);
      } else c.setRGB(1, 1, 1);

      const stars = g && g.state === "served" ? g.stars : (v.phase === "eat" || v.phase === "toTable" ? v.stars || 0 : 0);
      if (g && g.state === "served") v.stars = g.stars;
      const show = v.phase === "wait" || v.phase === "in"
        ? ["wait", Math.round(pat * 30)].join("|")
        : ["star", v.stars || 0].join("|");
      v.bubble.visible = v.phase !== "out";
      if (v.bubble.userData.sig !== show) {
        v.bubble.userData.sig = show;
        if (v.phase === "wait" || v.phase === "in") v.bubble.userData.show(pat, 0);
        else v.bubble.userData.show(0, v.stars || stars || 1);
      }
    }

    /* 집게줄에 걸린 주문서 */
    for (let i = 0; i < slipG.length; i++) {
      const g = S.guests.filter(x => x.spot === i && x.state === "waiting")[0];
      slipG[i].visible = !!g;
      if (!g) continue;
      const sg = g.order.key + "|" + g.no;
      if (slipG[i].userData.sig !== sg) {
        slipG[i].userData.sig = sg;
        slipG[i].userData.show(g.order.name, g.no);
      }
    }

    /* 점장 */
    if (S.ev && S.ev.kind === "boss") {
      boss.visible = true;
      const t = 1 - S.ev.t / 3.4;
      boss.position.set(-3.2, 0.95, 2.4 - Math.min(1, t * 3) * 0.9);
    } else boss.visible = false;

    /* 손에 든 것은 arms.js 가 그린다 */

    /* 조준점이 닿은 것 */
    if (focusMesh) {
      focusMesh.updateWorldMatrix(true, false);
      const bb = new THREE.Box3().setFromObject(focusMesh);
      const size = bb.getSize(new THREE.Vector3());
      const cen = bb.getCenter(new THREE.Vector3());
      outline.position.copy(cen);
      const pulse = 1.03 + Math.sin(tsteam * 7) * 0.012;
      outline.scale.set((size.x + 0.05) * pulse, (size.y + 0.05) * pulse, (size.z + 0.05) * pulse);
      outline.visible = true;
    } else outline.visible = false;

    /* 떠오르는 점수 */
    if (popT > 0) {
      popT = Math.max(0, popT - dt);
      const up = (1.5 - popT) * 0.45;
      popPanel.position.set(popAt.x, popAt.y + up, popAt.z);
      popPanel.userData.base = Math.min(1, popT * 1.8);
      popPanel.visible = popT > 0.02;
    } else popPanel.visible = false;

    /* 떠 있는 판 손보기 — 멀면 사라지고 가장자리에선 안으로 민다 */
    if (camera) facePanels(camera);
  }

  function showMark(x, z) {
    if (x === null) { mark.visible = false; return; }
    mark.visible = true;
    mark.position.set(x, 0.01 + Math.sin(performance.now() / 300) * 0.004, z);
  }

  return {
    scene, pickables, update, showMark, fridge, showScore,
    /* 무거우면 켜는 것부터 끈다 — 그림자, 김·연기 입자 순서 */
    setQuality(q) {
      sun.castShadow = !!q.shadows;
      for (let i = 0; i < steam.length; i++) {
        steam[i].visible = i < q.steam;
        if (!steam[i].visible) steam[i].material.opacity = 0;
      }
      for (let i = 0; i < smoke.length; i++) {
        smoke[i].visible = i < q.smoke;
        if (!smoke[i].visible) smoke[i].material.opacity = 0;
      }
    },
    partCount: () => steam.filter(s2 => s2.visible).length +
      smoke.filter(s2 => s2.visible).length,
    /* 검사용 — 걸어 다니는 손님이 지금 어디에 있나 */
    guestSpot: (i) => GUEST_SPOTS[i] || null,
    guestInfo: () => Array.from(guestVis.values()).map(v => ({
      phase: v.phase, x: +v.px.toFixed(2), z: +v.pz.toFixed(2), seat: v.seat,
      stars: v.stars, 말풍선: v.bubble.userData.sig, 보임: v.bubble.visible,
      캔버스: v.bubble.material.map.image.width + "x" + v.bubble.material.map.image.height,
      불투명: +v.bubble.material.opacity.toFixed(2) })),
    sun,
    dispose() {
      scene.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ms) m.dispose();
        }
      });
    },
  };
}

/* 가구 박스들 — 걸어 다닐 때 부딪히는 것 */
export function colliders() {
  const out = [];
  for (const id of Object.keys(STATIONS)) {
    const st = STATIONS[id];
    out.push({ x0: st.cx - st.w / 2, x1: st.cx + st.w / 2,
               z0: st.cz - st.d / 2, z1: st.cz + st.d / 2 });
  }
  return out;
}
