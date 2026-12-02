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
  CONFIG, ROOM, STATIONS, ASSET_MAP, GRIDDLE_SLOTS, GUEST_SPOTS, BINS, ING,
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

/* 글자 한 줄을 그린 판. 바뀔 때만 다시 그린다. */
function makeLabel(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({ map: t, depthTest: true, transparent: true });
  const s = new THREE.Sprite(m);
  s.userData.redraw = (...a) => { draw(c.getContext("2d"), c, ...a); t.needsUpdate = true; };
  return s;
}

const FONT = "Pretendard, system-ui, sans-serif";

function box(w, h, d, color) {
  return new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color: color })
  );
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

  /* --- 바닥 --- */
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM.w, ROOM.d),
    new THREE.MeshLambertMaterial({ color: ASSET_MAP.floor.color })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  /* 타일 줄눈 */
  const grid = new THREE.GridHelper(ROOM.w, ROOM.w * 2, 0xA89C88, 0xA89C88);
  grid.position.y = 0.002;
  grid.material.opacity = 0.35;
  grid.material.transparent = true;
  scene.add(grid);

  /* --- 천장 : 없으면 세로 화면에서 위쪽이 통째로 하늘이 된다 --- */
  const ceil = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM.w, ROOM.d),
    new THREE.MeshLambertMaterial({ color: 0xF6F3EC })
  );
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = ROOM.h;
  scene.add(ceil);
  /* 형광등 두 줄 */
  for (let i = 0; i < 2; i++) {
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.06, 0.22),
      new THREE.MeshBasicMaterial({ color: 0xFFFBEF })
    );
    lamp.position.set(0, ROOM.h - 0.05, -1.4 + i * 2.4);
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
  const walls = [
    [0, ROOM.h / 2, -ROOM.d / 2, ROOM.w, ROOM.h, 0.2],
    [0, ROOM.h / 2, ROOM.d / 2, ROOM.w, ROOM.h, 0.2],
    [-ROOM.w / 2, ROOM.h / 2, 0, 0.2, ROOM.h, ROOM.d],
    [ROOM.w / 2, ROOM.h / 2, 0, 0.2, ROOM.h, ROOM.d],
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
  /* 가게 이름 — 카운터 뒤쪽 벽에 */
  const sign = makeLabel(512, 128, (g, c) => {
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = "#2B241F";
    g.beginPath(); g.roundRect(6, 20, c.width - 12, 88, 18); g.fill();
    g.fillStyle = "#FFF8EC";
    g.font = "900 54px " + FONT;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("꼬직토스트", c.width / 2, 66);
  });
  sign.userData.redraw();
  sign.scale.set(1.4, 0.35, 1);
  sign.position.set(0, 2.32, -2.84);
  scene.add(sign);

  /* --- 가구 --- */
  const furn = {};
  for (const id of Object.keys(STATIONS)) {
    const st = STATIONS[id];
    const m = box(st.w, st.h, st.d, ASSET_MAP[id] ? ASSET_MAP[id].color : 0xBBBBBB);
    m.position.set(st.cx, st.h / 2, st.cz);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    furn[id] = m;
    /* 냉장고·선반·철판은 칸마다 따로 집고, 카운터는 가구일 뿐이다.
       카운터를 집는 자리로 두면 그 너머의 손님을 조준할 수 없다. */
    if (id !== "fridge" && id !== "shelf" && id !== "griddle" && id !== "counter")
      put(m, { station: id });
  }
  /* 철판 윗면은 더 어둡게 — 달궈진 쇠 */
  const plate = box(STATIONS.griddle.w - 0.1, 0.06, STATIONS.griddle.d - 0.1, 0x3A342E);
  plate.position.set(STATIONS.griddle.cx, STATIONS.griddle.h + 0.01, STATIONS.griddle.cz);
  scene.add(plate);

  /* --- 냉장고 · 선반 칸 : 집는 자리 --- */
  const binLabels = {};
  for (const b of BINS) {
    const st = STATIONS[b.at];
    const n = BINS.filter(x => x.at === b.at).length;
    const bw = Math.min(0.62, (st.w - 0.2) / n - 0.08);
    const x0 = st.cx - (st.w - 0.2) / 2 + (st.w - 0.2) / n * (b.i + 0.5);
    const zf = st.cz + st.d / 2 + 0.03;
    const py = b.at === "fridge" ? 1.15 : 0.92;
    const panel = box(bw, 0.62, 0.06, ING[b.ing].color);
    panel.position.set(x0, py, zf);
    panel.castShadow = true;
    scene.add(panel);
    put(panel, { station: b.at, ing: b.ing });

    /* 칸마다 무엇이 들었는지 — 받은 그림을 문에 붙인다 */
    const a = ASSET_MAP[b.ing];
    if (a && a.img) {
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(bw * 0.82, bw * 0.82),
        new THREE.MeshBasicMaterial({
          map: tex(a.img), transparent: true, alphaTest: 0.5,
        })
      );
      face.position.set(x0, py, zf + 0.035);
      scene.add(face);
    }

    const lab = makeLabel(200, 110, (g, c, name, left) => {
      g.clearRect(0, 0, c.width, c.height);
      g.fillStyle = "rgba(255,248,236,.94)";
      g.beginPath(); g.roundRect(8, 8, c.width - 16, c.height - 16, 16); g.fill();
      g.fillStyle = "#2B241F";
      g.font = "800 34px " + FONT;
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(name, c.width / 2, 40);
      g.fillStyle = left > 0 ? "#2B241F" : "#D1402A";
      g.font = "900 44px " + FONT;
      g.fillText(left > 0 ? left + "개" : "없음", c.width / 2, 82);
    });
    lab.userData.redraw(ING[b.ing].name, CONFIG.stock0);
    lab.userData.last = -1;
    lab.scale.set(0.42, 0.23, 1);
    lab.position.set(x0, (b.at === "fridge" ? 1.15 : 0.92) + 0.52, zf + 0.02);
    scene.add(lab);
    binLabels[b.ing] = lab;
  }

  /* --- 철판 3칸 --- */
  const slotG = [];
  for (let i = 0; i < GRIDDLE_SLOTS.length; i++) {
    const p = GRIDDLE_SLOTS[i];
    const pad = box(0.78, 0.02, 0.78, 0x2F2A25);
    pad.position.set(p.x, STATIONS.griddle.h + 0.045, p.z);
    scene.add(pad);
    put(pad, { station: "griddle", slot: i });
    /* 어느 칸인지 보이게 테두리를 긋는다 — 검은 철판 위의
       검은 네모는 가까이 가도 구분이 안 된다 */
    const ring = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.78, 0.78)),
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
    const gauge = makeLabel(220, 60, (c2d, c, v, state) => {
      c2d.clearRect(0, 0, c.width, c.height);
      c2d.fillStyle = "rgba(20,16,14,.72)";
      c2d.beginPath(); c2d.roundRect(6, 14, c.width - 12, 32, 16); c2d.fill();
      if (state === "raw") {
        c2d.fillStyle = "rgba(255,255,255,.3)";
        const x0 = 10 + (c.width - 20) * CONFIG.goldFrom;
        c2d.fillRect(x0, 18, (c.width - 20) * (CONFIG.goldTo - CONFIG.goldFrom), 24);
        c2d.fillStyle = v >= CONFIG.goldFrom && v <= CONFIG.goldTo ? "#8CE0A0" : "#F0B957";
        c2d.beginPath();
        c2d.roundRect(10, 18, Math.max(6, (c.width - 20) * v), 24, 12); c2d.fill();
      } else {
        c2d.fillStyle = state === "burnt" ? "#D1402A" : (state === "cooked" ? "#8CE0A0" : "#E8C86A");
        c2d.font = "900 28px " + FONT;
        c2d.textAlign = "center"; c2d.textBaseline = "middle";
        c2d.fillText(state === "burnt" ? "탔다" : (state === "cooked" ? "잘 구움" : "덜 익음"),
          c.width / 2, 30);
      }
    });
    gauge.userData.redraw(0, "raw");
    gauge.scale.set(0.52, 0.14, 1);
    gauge.position.set(p.x, STATIONS.griddle.h + 0.48, p.z);
    gauge.visible = false;
    scene.add(gauge);

    slotG.push({ group: g, art: art, gauge: gauge, key: null, shown: null });
  }

  /* 철판 위의 김 */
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

  /* --- 소스대 위 펌프 둘 --- */
  for (let i = 0; i < 2; i++) {
    const b = box(0.16, 0.34, 0.16, i ? 0xE0A23C : 0xD2432F);
    b.position.set(STATIONS.sauce.cx, STATIONS.sauce.h + 0.17, STATIONS.sauce.cz - 0.3 + i * 0.6);
    b.castShadow = true;
    scene.add(b);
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

  const packGauge = makeLabel(220, 60, (c2d, c, v) => {
    c2d.clearRect(0, 0, c.width, c.height);
    c2d.fillStyle = "rgba(20,16,14,.72)";
    c2d.beginPath(); c2d.roundRect(6, 14, c.width - 12, 32, 16); c2d.fill();
    c2d.fillStyle = "rgba(255,255,255,.3)";
    const x0 = 10 + (c.width - 20) * CONFIG.sauceFrom;
    c2d.fillRect(x0, 18, (c.width - 20) * (CONFIG.sauceTo - CONFIG.sauceFrom), 24);
    c2d.fillStyle = v >= CONFIG.sauceFrom && v <= CONFIG.sauceTo ? "#8CE0A0" : "#D2432F";
    c2d.beginPath(); c2d.roundRect(10, 18, Math.max(6, (c.width - 20) * Math.min(1, v)), 24, 12); c2d.fill();
  });
  packGauge.userData.redraw(0);
  packGauge.scale.set(0.52, 0.14, 1);
  packGauge.position.set(STATIONS.pack.cx, STATIONS.pack.h + 0.5, STATIONS.pack.cz);
  packGauge.visible = false;
  scene.add(packGauge);

  /* --- 손님 두 자리 --- */
  const guestSlots = GUEST_SPOTS.map((p, i) => {
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.visible = false;
    scene.add(g);

    const body = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex(ASSET_MAP.guestA.img), transparent: true, alphaTest: 0.4,
    }));
    body.scale.set(ASSET_MAP.guestA.size, ASSET_MAP.guestA.size, 1);
    body.position.y = ASSET_MAP.guestA.size / 2;
    g.add(body);

    /* 집는 자리는 가슴 위로 올린다 — 낮게 두면 조준선이 카운터에
       먼저 막힌다. 스프라이트 자체는 레이캐스트가 느슨해서 안 쓴다. */
    const hitBox = box(0.7, 1.5, 0.4, 0xffffff);
    hitBox.material.visible = false;
    hitBox.position.y = 1.25;
    g.add(hitBox);
    put(hitBox, { station: "guest", gi: i });

    /* 주문 이름은 집게줄의 주문서가 맡는다. 여기는 얼마나
       기다렸는지, 그리고 받아 갈 때의 별점만. 둘 다 이름을 적으면
       카운터 앞이 같은 글자로 뒤덮인다. */
    const bubble = makeLabel(320, 180, (c2d, c, name, pat, stars) => {
      c2d.clearRect(0, 0, c.width, c.height);
      c2d.fillStyle = "rgba(255,248,236,.96)";
      c2d.beginPath(); c2d.roundRect(8, 8, c.width - 16, 120, 22); c2d.fill();
      c2d.strokeStyle = "#2B241F"; c2d.lineWidth = 5; c2d.stroke();
      c2d.fillStyle = "#2B241F";
      c2d.font = "900 44px " + FONT;
      c2d.textAlign = "center"; c2d.textBaseline = "middle";
      if (stars > 0) {
        /* 별은 기호 문자가 아니라 도형으로 찍는다 */
        for (let k = 0; k < 5; k++) {
          c2d.beginPath();
          const cx = c.width / 2 - 112 + k * 56, cy = 60, r = 22;
          for (let p = 0; p < 10; p++) {
            const a = -Math.PI / 2 + p * Math.PI / 5;
            const rr = p % 2 ? r * 0.46 : r;
            const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
            if (p) c2d.lineTo(px, py); else c2d.moveTo(px, py);
          }
          c2d.closePath();
          c2d.fillStyle = k < stars ? "#F0B23C" : "#E4DED2";
          c2d.fill();
        }
      } else {
        c2d.fillStyle = "#9A9087";
        c2d.font = "800 30px " + FONT;
        c2d.fillText("기다리는 중", c.width / 2, 44);
        c2d.fillStyle = "#E4DED2";
        c2d.beginPath(); c2d.roundRect(32, 74, c.width - 64, 24, 12); c2d.fill();
        c2d.fillStyle = pat > 0.5 ? "#5FA86E" : (pat > 0.25 ? "#E0A23C" : "#D1402A");
        c2d.beginPath();
        c2d.roundRect(32, 74, Math.max(10, (c.width - 64) * pat), 24, 12); c2d.fill();
      }
    });
    /* 작게. 주문 내용은 집게줄의 주문서가 크게 보여 주고, 여기는
       누가 얼마나 기다렸는지만 알면 된다. */
    bubble.userData.redraw("", 1, 0);
    bubble.scale.set(0.56, 0.32, 1);
    bubble.position.y = 1.66;
    g.add(bubble);

    return { group: g, body: body, bubble: bubble, hitBox: hitBox, key: null };
  });

  /* --- 카운터 위 주문서 집게줄 ---
     기다리는 주문이 여기 걸린다. 손님을 등지고 있어도 무엇이
     밀려 있는지 보이고, 비어 있던 남쪽 벽도 채워진다. */
  {
    const c = STATIONS.counter;
    const wire = box(c.w, 0.025, 0.025, 0x8B8177);
    wire.position.set(c.cx, 2.12, c.cz + 0.72);
    scene.add(wire);
    for (let i = 0; i < 2; i++) {
      const clip = box(0.07, 0.07, 0.05, 0x6E645B);
      clip.position.set(c.cx - 0.6 + i * 1.2, 2.12, c.cz + 0.72);
      scene.add(clip);
    }
  }
  const slipG = GUEST_SPOTS.map((p, i) => {
    const c = STATIONS.counter;
    const s = makeLabel(260, 170, (g2, cv2, name, no) => {
      g2.clearRect(0, 0, cv2.width, cv2.height);
      g2.fillStyle = "#FFFCF4";
      g2.beginPath(); g2.roundRect(10, 6, cv2.width - 20, cv2.height - 16, 10); g2.fill();
      g2.strokeStyle = "#CFC7B8"; g2.lineWidth = 4; g2.stroke();
      g2.fillStyle = "#2B241F";
      g2.font = "900 42px " + FONT;
      g2.textAlign = "center"; g2.textBaseline = "middle";
      g2.fillText(name, cv2.width / 2, 62);
      g2.fillStyle = "#9A9087";
      g2.font = "700 28px " + FONT;
      g2.fillText("#" + no, cv2.width / 2, 112);
    });
    s.userData.redraw("", 0);
    s.scale.set(0.5, 0.33, 1);
    s.position.set(c.cx - 0.6 + i * 1.2, 1.95, c.cz + 0.72);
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

  /* --- 내 손과 들고 있는 것 (카메라에 붙는다) --- */
  /* 세로 화면은 가로 시야가 좁다. 손을 바깥쪽에 두면 화면 밖으로
     밀려나서 아예 안 보인다 — 가운데 아래로 당겨 둔다. */
  const handRig = new THREE.Group();
  const glove = box(0.13, 0.14, 0.2, ASSET_MAP.glove.color);
  glove.position.set(0.14, -0.3, -0.56);
  glove.rotation.set(0.28, -0.22, 0.12);
  handRig.add(glove);
  /* 소맷부리 — 이게 없으면 그냥 흰 네모로 보인다 */
  const cuff = box(0.15, 0.06, 0.1, 0xE3DFD6);
  cuff.position.set(0.155, -0.345, -0.49);
  cuff.rotation.copy(glove.rotation);
  handRig.add(cuff);
  const heldG = new THREE.Group();
  heldG.position.set(0.14, -0.22, -0.58);
  handRig.add(heldG);

  const heldArt = {};
  for (const k of Object.keys(ING)) {
    const a = ASSET_MAP[k];
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(a.size * 0.72, a.size * 0.72),
      new THREE.MeshBasicMaterial({ map: tex(a.img), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide })
    );
    m.rotation.x = -0.9;
    m.visible = false;
    heldG.add(m);
    heldArt[k] = m;
  }
  const heldSauce = box(0.09, 0.2, 0.09, 0xD2432F); heldSauce.visible = false; heldG.add(heldSauce);
  const heldToast = box(0.26, 0.11, 0.22, 0xF2EFE6); heldToast.visible = false; heldG.add(heldToast);
  const heldCrate = box(0.24, 0.2, 0.2, ASSET_MAP.crate.color); heldCrate.visible = false; heldG.add(heldCrate);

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
  function update(S, dt, focusMesh) {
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
      }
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
        sg.gauge.userData.redraw(sl.cook, sl.state);
      }
    }
    for (const s of steam) {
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

    /* 남은 개수 */
    for (const b of BINS) {
      const lab = binLabels[b.ing];
      if (lab.userData.last !== S.stock[b.ing]) {
        lab.userData.last = S.stock[b.ing];
        lab.userData.redraw(ING[b.ing].name, S.stock[b.ing]);
      }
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
      packGauge.userData.redraw(p.sauce);
    }

    /* 손님 */
    for (let i = 0; i < guestSlots.length; i++) {
      const gs = guestSlots[i];
      const g = S.guests.filter(x => x.spot === i && x.state !== "left")[0];
      gs.group.visible = !!g;
      gs.hitBox.userData.focus.gi = g ? S.guests.indexOf(g) : -1;
      if (!g) { gs.key = null; continue; }
      const want = (g.who === "A"
        ? (g.state === "served" ? "guestAHappy" : "guestA")
        : (g.state === "served" ? "guestBHappy" : "guestB"));
      if (gs.key !== want) {
        gs.key = want;
        gs.body.material.map = tex(ASSET_MAP[want].img);
        gs.body.material.needsUpdate = true;
        gs.body.scale.set(ASSET_MAP[want].size, ASSET_MAP[want].size, 1);
        gs.body.position.y = ASSET_MAP[want].size / 2;
      }
      const sig = g.order.key + "|" + Math.round(g.patience * 30) + "|" + (g.stars || 0);
      if (gs.bubble.userData.sig !== sig) {
        gs.bubble.userData.sig = sig;
        gs.bubble.userData.redraw(g.order.name, Math.max(0, g.patience), g.state === "served" ? g.stars : 0);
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
        slipG[i].userData.redraw(g.order.name, g.no);
      }
    }

    /* 점장 */
    if (S.ev && S.ev.kind === "boss") {
      boss.visible = true;
      const t = 1 - S.ev.t / 3.4;
      boss.position.set(-3.2, 0.95, 2.4 - Math.min(1, t * 3) * 0.9);
    } else boss.visible = false;

    /* 손에 든 것 */
    const h = S.hand;
    for (const k in heldArt) heldArt[k].visible = false;
    heldSauce.visible = false; heldToast.visible = false; heldCrate.visible = false;
    if (h && h.kind === "ing" && heldArt[h.key]) {
      const m = heldArt[h.key];
      m.visible = true;
      const v = h.state === "burnt" ? 0.3 : (h.state === "cooked" ? 0.72 : 0.9);
      m.material.color.setRGB(v, v * 0.97, v * 0.93);
    } else if (h && h.kind === "sauce") heldSauce.visible = true;
    else if (h && h.kind === "toast") heldToast.visible = true;
    else if (h && h.kind === "crate") heldCrate.visible = true;

    /* 조준점이 닿은 것 */
    if (focusMesh) {
      focusMesh.updateWorldMatrix(true, false);
      const bb = new THREE.Box3().setFromObject(focusMesh);
      const size = bb.getSize(new THREE.Vector3());
      const cen = bb.getCenter(new THREE.Vector3());
      outline.position.copy(cen);
      outline.scale.set(size.x + 0.04, size.y + 0.04, size.z + 0.04);
      outline.visible = true;
    } else outline.visible = false;
  }

  function showMark(x, z) {
    if (x === null) { mark.visible = false; return; }
    mark.visible = true;
    mark.position.set(x, 0.01 + Math.sin(performance.now() / 300) * 0.004, z);
  }

  return {
    scene, pickables, update, showMark,
    handRig, sun,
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
