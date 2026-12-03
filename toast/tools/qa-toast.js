/* ============================================================
   꼬직 · 토스트 알바 (3D) — 검사
   ============================================================
   가게 규칙(kitchen.js)과 치수(config.js), 도전장(hud.js)은
   three.js 를 쓰지 않으므로 브라우저 없이 그대로 돌린다.
   실제로 집고 굽고 쌓고 뿌리고 내보내면서 숫자가 맞는지 본다.

     node toast/tools/qa-toast.js

   걸어 다니기·조준·그리기는 여기서 못 본다. 그건 실제 크롬에서
   확인한다(보고서의 "브라우저 검증" 항목).
   ============================================================ */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const has = (f) => fs.existsSync(path.join(ROOT, f));

let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log("  OK  " + label); }
  else { fail++; console.log("  XX  " + label + (extra === undefined ? "" : "   -> " + extra)); }
}
function sec(t) { console.log("\n== " + t + " =="); }
const near = (a, b, tol) => Math.abs(a - b) <= tol;

(async () => {
  const C = await import("../config.js");
  const K = await import("../kitchen.js");
  const H = await import("../hud.js");
  const { CONFIG, STATIONS, ROOM, ING, ORDERS, GRIDDLE_SLOTS, GUEST_SPOTS, BINS,
          ASSET_MAP, GRADES, TUTORIAL, TODO, START, josa } = C;

  const HTML = read("index.html");
  const CSS = read("style.css");
  const SRC = ["config.js", "kitchen.js", "world.js", "player.js", "hud.js", "game.js"]
    .map(f => read(f)).join("\n");

  /* 한 판을 처음부터 돌리는 도구 ---------------------------------- */
  /* 한 판. quiet 를 주면 새 손님도 방해 이벤트도 끼어들지 않는다 —
     한 가지만 보려고 만든 판에서 손님이 늘면 무엇을 세는지 흐려진다. */
  function game(orderKey, quiet) {
    const S = K.newGame();
    S.state = "play";
    S.clockOn = true;
    S.guests.length = 0;
    K.addGuest(S, orderKey || "ham");
    if (quiet) { S.nextGuest = 1e9; S.evCount = CONFIG.eventMax; }
    return S;
  }
  const F = (station, extra) => Object.assign({ station }, extra || {});
  const binOf = (ing) => BINS.filter(b => b.ing === ing)[0].at;

  /* 재료를 집어서 철판 slot 에 올린다 */
  function toGriddle(S, ing, slot) {
    K.use(S, F(binOf(ing), { ing }));
    return K.use(S, F("griddle", { slot }));
  }
  /* 황금 구간까지 굽고 뒤집는다 */
  function cookTo(S, slot, where) {
    const sl = S.slots[slot];
    const want = where === "burn" ? 999 : (where === "early" ? 2 : null);
    for (let i = 0; i < 3000; i++) {
      if (!sl || sl.state !== "raw") break;
      if (where === "early" && sl.cook > 0.05) break;
      if (where !== "burn" && where !== "early" &&
          sl.cook >= CONFIG.goldFrom && sl.cook <= CONFIG.goldTo) break;
      K.tick(S, 1 / 60);
    }
    if (where !== "burn") K.use(S, F("griddle", { slot }));
    else for (let i = 0; i < 3000 && S.slots[slot] && S.slots[slot].state === "raw"; i++) K.tick(S, 1 / 60);
    return S.slots[slot];
  }
  /* 철판에서 집어 포장대에 올린다 */
  function slotToPack(S, slot) {
    K.use(S, F("griddle", { slot }));
    return K.use(S, F("pack"));
  }
  function pour(S, secs) {
    K.use(S, F("sauce"));
    const n = Math.round((secs === undefined ? 1.2 : secs) * 60);
    for (let i = 0; i < n; i++) K.useHold(S, F("pack"), 1 / 60);
    return K.endHold(S);
  }
  /* 주문 하나를 완벽하게 만들어 포장까지 */
  function makeToast(S, order, opt) {
    opt = opt || {};
    order = order || S.guests[0].order;
    order.grill.forEach((k, i) => {
      toGriddle(S, k, i);
      cookTo(S, i, opt.bake || "gold");
    });
    ["bread", "egg"].concat(order.grill.filter(k => k !== "bread" && k !== "egg"))
      .forEach(k => {
        const i = S.slots.findIndex(s => s && s.key === k);
        if (i >= 0) slotToPack(S, i);
      });
    for (const k of order.direct) {
      K.use(S, F(binOf(k), { ing: k }));
      K.use(S, F("pack"));
    }
    K.use(S, F("pack"));                  /* 윗빵 */
    pour(S, opt.sauce === undefined ? 1.2 : opt.sauce);
    K.use(S, F("pack"));                  /* 포장 */
    return S.hand;
  }

  console.log("토스트 알바 (3D) 검사");

  /* ========================================================== */
  sec("1. 파일과 배선");
  ["index.html", "style.css", "config.js", "kitchen.js", "world.js",
   "player.js", "hud.js", "game.js", "tools/serve.js"].forEach(f =>
    ok(has(f), f + " 가 있다"));
  ok(has("vendor/three.module.min.js"), "three.js 를 vendor 에 들고 있다");
  {
    const v = read("vendor/three.module.min.js");
    ok(v.length > 300000, "vendor three.js 가 온전하다", v.length + "바이트");
    ok(/Three\.js Authors/.test(v.slice(0, 400)), "three.js 원본 머리말이 있다");
    ok(/const t="169"/.test(v.slice(0, 600)) || /"169"/.test(v.slice(0, 600)),
       "버전이 고정돼 있다 (r169)");
  }
  ok(!/cdn|unpkg|jsdelivr/.test(SRC.replace(/pretendard[^"]*/gi, "")),
     "코드가 바깥 CDN 에서 라이브러리를 받지 않는다");
  ok(/<script src="\.\.\/analytics\.js"><\/script>/.test(HTML), "집계 한 줄이 붙어 있다");
  ok(/type="module"/.test(HTML), "모듈로 읽는다");
  ok(/viewport-fit=cover/.test(HTML), "노치 기기를 위해 viewport-fit 을 켰다");
  {
    const vs = HTML.match(/\?v=[0-9a-zA-Z-]+/g) || [];
    ok(vs.length >= 2, "css 와 js 에 버전을 붙였다", vs.length);
    ok(vs.every(v => v === vs[0]), "버전 문자열이 전부 같다", vs.join(" "));
  }
  {
    const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}★☆⭐]/u;
    ok(!emoji.test(HTML), "index.html 에 이모지·기호 문자가 없다");
    ok(!emoji.test(CSS), "style.css 에 이모지·기호 문자가 없다");
    ok(!emoji.test(SRC), "코드에 이모지·기호 문자가 없다");
  }
  ok(!/gradient|backdrop-filter|blur\(/.test(CSS), "그라데이션과 블러를 쓰지 않았다");
  ok(/Pretendard/.test(CSS) && /pretendard/.test(HTML), "기존 게임과 같은 폰트를 쓴다");
  ["cv", "hud", "clock", "stars", "cross", "act", "sub", "todo", "held",
   "tutBar", "tutText", "skipBtn", "guideArrow", "stick", "stickNub", "handBtn",
   "startOver", "startBtn", "battleOver", "bWho", "bCount", "bStart",
   "recipeOver", "recipeList", "recipeClose", "recipeBtn",
   "menuOver", "menuBtn", "menuClose", "muteBtn", "quitBtn",
   "endOver", "eGrade", "eScore", "eSay", "eServed", "eBurnt", "eStars",
   "shareBtn", "shareOff", "vsBtn", "againBtn", "saveBtn",
   "vsOver", "vScore", "vNames", "vVerdict", "vAgain", "vBack",
   "nickOver", "nickInput", "nickOk", "nickCancel", "toast", "bootMsg"]
    .forEach(id => ok(new RegExp('id="' + id + '"').test(HTML), "#" + id + " 가 있다"));

  sec("1-2. 이번에 고친 것들 (코드에 남아 있나)");
  {
    const W = read("world.js"), A = has("arms.js") ? read("arms.js") : "";
    ok(has("arms.js"), "두 팔이 따로 있다");
    ok(/makeArm\(1\)[\s\S]*makeArm\(-1\)|makeArm\(-1\)[\s\S]*makeArm\(1\)/.test(A) ||
       /makeArm\(1\), L = makeArm\(-1\)/.test(A), "왼팔과 오른팔을 둘 다 만든다");
    ok(/clearDepth\(\)/.test(read("game.js")),
       "팔은 깊이를 지우고 맨 위에 그린다 (벽에 파묻히지 않게)");
    ok(/poke\(\)/.test(A) && /flip\(\)/.test(A) && /serve/.test(A),
       "집기·뒤집기·건네기 동작이 있다");
    ok(ASSET_MAP.armSleeve && ASSET_MAP.armGlove,
       "팔도 ASSET_MAP 으로 바꿔 끼울 수 있다");

    /* 떠 있는 판: 글자 폭을 재서 판을 만들고, 크기가 바뀌면
       텍스처를 새로 만든다. 이걸 빼면 말풍선이 옛 그림에 멈춘다. */
    ok(/PAD_X|PAD_Y/.test(W), "판에 좌우·상하 여백 상수가 있다");
    ok(/measureText/.test(W), "글자 폭을 재서 판 크기를 정한다");
    ok(/new THREE\.CanvasTexture\(c\)[\s\S]{0,200}material\.map = nt|material\.map = nt/.test(W),
       "판 크기가 바뀌면 텍스처를 새로 만든다");
    ok(/depthTest: false/.test(W), "판이 가구에 파묻히지 않는다");
    ok(/facePanels/.test(W), "판이 거리에 따라 사라지고 가장자리에서 밀린다");
    ok(/fade: 2\.5/.test(W), "이름표는 2.5m 부터 흐려진다");

    /* 안내는 한 곳에서 한 문장만 */
    ok(/S\.tut \? "" : todoText/.test(read("hud.js")),
       "튜토리얼 중에는 하단 안내를 비운다");
    ok(/if \(S\.tut\) continue;/.test(read("kitchen.js")),
       "튜토리얼 중에는 인내심이 줄지 않는다");

    /* 냉장고 · 철판 · 손님 */
    ok(/station: "door"/.test(W), "냉장고 문을 조준해서 연다");
    ok(/찬 김|chill/.test(W), "문을 열면 찬 김이 난다");
    ok(/3\b[\s\S]{0,40}want = 0/.test(W) || /> 3\) want = 0/.test(W),
       "3m 넘게 멀어지면 문이 저절로 닫힌다");
    ok(/knobs/.test(W) && /기름받이/.test(W), "철판에 불 조절 손잡이와 기름받이가 있다");
    ok(/smoke/.test(W), "탄 것에서 검은 연기가 난다");
    ok(/TABLES/.test(W) && /CHAIRS/.test(W), "홀에 테이블과 의자가 있다");
    ok(/guestVis/.test(W) && /phase/.test(W), "손님이 걸어 들어와 앉았다 나간다");
    ok(/showScore/.test(W), "받은 점수가 떠오른다");
  }

  sec("2. 에셋");
  ok(has("assets/toast-ingredients/bread.png"), "받은 원본 PNG 를 그대로 두었다");
  {
    let big = 0, small = 0;
    for (const f of fs.readdirSync(path.join(ROOT, "assets/ing"))) {
      const n = fs.statSync(path.join(ROOT, "assets/ing", f)).size;
      if (n > 60000) big++; else small++;
    }
    ok(big === 0, "게임이 읽는 텍스처가 모두 60KB 이하다", big + "장 초과");
    ok(small >= 7, "줄인 텍스처 일곱 장이 있다", small);
  }
  ["ppaguli", "ppaguli_grin", "eunha", "eunha_happy"].forEach(n =>
    ok(has("assets/opt/" + n + ".webp"), "손님용 " + n + ".webp 가 있다"));
  {
    const used = Object.keys(ASSET_MAP).filter(k => ASSET_MAP[k].img);
    used.forEach(k => ok(has(ASSET_MAP[k].img), "ASSET_MAP 의 " + k + " 파일이 실제로 있다",
      ASSET_MAP[k].img));
    ok(used.length >= 10, "ASSET_MAP 이 그림을 열 장 이상 쓴다", used.length);
    ok(Object.keys(ASSET_MAP).every(k => ASSET_MAP[k].img || ASSET_MAP[k].color !== undefined),
       "ASSET_MAP 의 모든 항목이 그림이나 색을 가진다");
  }
  /* 주석에는 적어 둬도 되지만, 실제로 읽는 주소여서는 안 된다 */
  ok(!/["']assets\/toast-ingredients/.test(SRC), "게임은 무거운 원본을 읽지 않는다");

  sec("3. 가게 치수");
  /* 주방은 8m x 6m 이고, 손님이 앉는 홀이 카운터 너머로 더 붙는다 */
  ok(ROOM.w === 8 && ROOM.d >= 6, "주방 폭 8m, 홀까지 더한 깊이", ROOM.w + "x" + ROOM.d);
  {
    /* 카운터가 주방 폭을 막아야 홀로 걸어 나가지 못한다 */
    const c = STATIONS.counter;
    const leftGap = (c.cx - c.w / 2) - (-ROOM.w / 2);
    const rightGap = (ROOM.w / 2) - (c.cx + c.w / 2);
    const pack = STATIONS.pack;
    const rightBlocked = rightGap < CONFIG.playerR * 2 ||
      (pack.cx - pack.w / 2) - (c.cx + c.w / 2) < CONFIG.playerR * 2;
    ok(leftGap < CONFIG.playerR * 2, "카운터 왼쪽 틈으로 못 빠져나간다", leftGap.toFixed(2));
    ok(rightBlocked, "카운터 오른쪽도 막혀 있다", rightGap.toFixed(2));
  }
  {
    const ids = Object.keys(STATIONS);
    ok(ids.length === 8, "자리가 여덟 군데다", ids.length);
    for (const id of ids) {
      const s = STATIONS[id];
      ok(s.cx - s.w / 2 >= -ROOM.w / 2 && s.cx + s.w / 2 <= ROOM.w / 2 &&
         s.cz - s.d / 2 >= -ROOM.d / 2 && s.cz + s.d / 2 <= ROOM.d / 2,
         id + " 이(가) 가게 안에 있다");
    }
    /* 서로 겹치지 않는다 */
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const a = STATIONS[ids[i]], b = STATIONS[ids[j]];
        const over = Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 &&
                     Math.abs(a.cz - b.cz) < (a.d + b.d) / 2;
        ok(!over, ids[i] + " 와(과) " + ids[j] + " 가 겹치지 않는다");
      }
    /* 앞에 서는 자리가 어느 가구에도 끼지 않고, 손이 닿는다.
       제 가구만 보면 안 된다 — 선반 앞 자리가 철판에 막혀
       걸어갈 수조차 없던 적이 있다. */
    for (const id of ids) {
      const s = STATIONS[id];
      let blocker = null;
      for (const other of ids) {
        const o = STATIONS[other];
        if (Math.abs(s.at[0] - o.cx) < o.w / 2 + CONFIG.playerR &&
            Math.abs(s.at[1] - o.cz) < o.d / 2 + CONFIG.playerR) { blocker = other; break; }
      }
      ok(!blocker, id + " 앞에 설 자리가 어느 가구에도 끼지 않는다", blocker);
      const d = Math.hypot(s.at[0] - s.cx, s.at[1] - s.cz);
      ok(d <= CONFIG.reach + Math.max(s.w, s.d) / 2,
         id + " 는 그 자리에서 손이 닿는다", d.toFixed(2));
    }
  }
  GRIDDLE_SLOTS.forEach((p, i) => {
    const g = STATIONS.griddle;
    ok(Math.abs(p.x - g.cx) <= g.w / 2 && Math.abs(p.z - g.cz) <= g.d / 2,
       "철판 " + (i + 1) + "칸이 철판 위에 있다");
  });
  ok(GRIDDLE_SLOTS.length === 3, "굽는 자리가 세 칸이다", GRIDDLE_SLOTS.length);
  GUEST_SPOTS.forEach((p, i) => {
    const c = STATIONS.counter;
    ok(p.z > c.cz + c.d / 2, "손님 자리 " + i + " 가 카운터 건너편이다");
    ok(Math.abs(p.z) < ROOM.d / 2, "손님 자리 " + i + " 가 가게 안이다");
    /* 카운터 앞에서 손이 닿는다 */
    const d = Math.hypot(p.x - c.at[0], p.z - c.at[1]);
    ok(d <= CONFIG.reach, "손님 자리 " + i + " 에 카운터 앞에서 손이 닿는다", d.toFixed(2));
  });
  {
    const inFurn = Object.keys(STATIONS).some(id => {
      const s = STATIONS[id];
      return Math.abs(START.x - s.cx) < s.w / 2 + CONFIG.playerR &&
             Math.abs(START.z - s.cz) < s.d / 2 + CONFIG.playerR;
    });
    ok(!inFurn, "시작 자리가 가구에 끼어 있지 않다");
  }
  ok(CONFIG.eyeH > 1.4 && CONFIG.eyeH < 1.8, "눈높이가 1.5m 쯤이다", CONFIG.eyeH);
  ok(CONFIG.maxPixelRatio <= 2, "픽셀 비율이 2 를 넘지 않는다");

  sec("4. 주문과 재료");
  ok(ORDERS.length === 3, "주문이 세 가지다");
  ok(ORDERS.every(o => o.grill.includes("bread") && o.grill.includes("egg")),
     "모든 주문에 빵과 계란이 들어간다");
  ORDERS.forEach(o => ok(o.grill.length <= GRIDDLE_SLOTS.length,
    o.name + " 의 굽는 재료가 철판 칸 수를 넘지 않는다", o.grill.length));
  ok(ORDERS.filter(o => o.key === "all")[0].direct.length === 2, "전부 다는 바로 올리는 게 둘이다");
  ok(Object.keys(ING).every(k => ING[k].name && ING[k].color !== undefined),
     "재료마다 이름과 색이 있다");
  ok(ING.bread.n === 2, "빵은 두 장이 한 묶음이다", ING.bread.n);
  ok(!ING.cheese.grill && !ING.cabbage.grill, "치즈와 양배추는 굽지 않는다");
  ok(K.fillsOf(ORDERS[0]).join(",") === "ham,cheese", "햄치즈의 속재료", K.fillsOf(ORDERS[0]));
  ok(K.fillsOf(ORDERS[2]).length === 3, "전부 다의 속재료가 셋이다");
  ok(BINS.length === 5, "재료 칸이 다섯이다");
  ok(BINS.every(b => ING[b.ing] && STATIONS[b.at]), "칸마다 재료와 자리가 맞물린다");

  sec("5. 집기 — 한 번에 하나만");
  {
    const S = game();
    ok(S.stock.bread === CONFIG.stock0, "처음 재고", S.stock.bread);
    ok(K.use(S, F("fridge", { ing: "bread" })).ok, "빵을 집는다");
    ok(S.hand && S.hand.key === "bread", "손에 빵이 들렸다");
    ok(S.stock.bread === CONFIG.stock0 - 1, "재고가 하나 줄었다", S.stock.bread);
    ok(!K.use(S, F("fridge", { ing: "egg" })).ok, "손이 차 있으면 또 못 집는다");
    ok(S.hand.key === "bread", "들고 있던 것이 그대로다");
    ok(K.focusLabel(S, F("fridge", { ing: "egg" })) === null, "그때는 안내도 안 뜬다");
  }
  {
    const S = game();
    S.stock.ham = 0;
    const r = K.use(S, F("shelf", { ing: "ham" }));
    ok(!r.ok, "없는 재료는 못 집는다");
    ok(/없다/.test(r.msg || ""), "없다고 알려 준다", r.msg);
    ok(K.focusLabel(S, F("shelf", { ing: "ham" })) === "햄 없음", "칸에도 없다고 뜬다",
       K.focusLabel(S, F("shelf", { ing: "ham" })));
  }
  ok(josa("빵", "을를") === "빵을" && josa("치즈", "을를") === "치즈를",
     "받침에 따라 조사가 바뀐다", josa("빵", "을를") + " / " + josa("치즈", "을를"));

  sec("6. 철판");
  {
    const S = game();
    toGriddle(S, "bread", 0);
    ok(S.slots[0] && S.slots[0].key === "bread", "빵이 1칸에 올라갔다");
    ok(S.hand === null, "손이 비었다");
    K.use(S, F("fridge", { ing: "egg" }));
    ok(!K.use(S, F("griddle", { slot: 0 })).ok, "찬 칸에는 못 올린다");
    ok(K.use(S, F("griddle", { slot: 1 })).ok, "빈 칸에는 올라간다");
  }
  {
    const S = game();
    K.use(S, F("shelf", { ing: "cheese" }));
    const r = K.use(S, F("griddle", { slot: 0 }));
    ok(!r.ok, "치즈는 철판에 안 올라간다");
    ok(/굽지 않는다/.test(r.msg || ""), "까닭을 알려 준다", r.msg);
    ok(S.hand && S.hand.key === "cheese", "손에 그대로 남는다");
  }
  {
    const S = game();
    toGriddle(S, "bread", 0);
    const sl = S.slots[0];
    K.tick(S, CONFIG.cookSec * CONFIG.goldFrom + 0.05);
    ok(sl.cook >= CONFIG.goldFrom && sl.cook <= CONFIG.goldTo, "황금 구간에 든다", sl.cook.toFixed(2));
    K.use(S, F("griddle", { slot: 0 }));
    ok(sl.state === "cooked", "황금일 때 뒤집으면 잘 구워진다", sl.state);
    ok(K.focusLabel(S, F("griddle", { slot: 0 })) === "집기", "이제 집을 수 있다");
  }
  {
    const S = game();
    toGriddle(S, "bread", 0);
    K.tick(S, 0.2);
    K.use(S, F("griddle", { slot: 0 }));
    ok(S.slots[0].state === "under", "너무 일찍 뒤집으면 덜 익는다", S.slots[0].state);
  }
  {
    const S = game();
    toGriddle(S, "bread", 0);
    let ev = [];
    for (let i = 0; i < 3000 && S.slots[0].state === "raw"; i++) ev = ev.concat(K.tick(S, 1 / 60));
    ok(S.slots[0].state === "burnt", "안 뒤집으면 탄다", S.slots[0].state);
    ok(S.burnt === 1, "태운 개수가 올라간다", S.burnt);
    ok(ev.some(e => e.kind === "burn"), "탔다고 알려 준다");
    ok(K.focusLabel(S, F("griddle", { slot: 0 })) === "탄 것 집기", "탄 것은 따로 안내한다");
    K.use(S, F("griddle", { slot: 0 }));
    ok(S.hand.state === "burnt" && S.slots[0] === null, "집으면 칸이 빈다");
    const r = K.use(S, F("pack"));
    ok(!r.ok && /탄 건/.test(r.msg || ""), "탄 것은 포장대에 못 올린다", r.msg);
    ok(K.use(S, F("bin")).ok && S.hand === null, "쓰레기통에 버려진다");
  }

  sec("7. 포장대 — 빵, 계란, 속재료, 윗빵");
  {
    const S = game();
    toGriddle(S, "egg", 0); cookTo(S, 0);
    K.use(S, F("griddle", { slot: 0 }));
    const r = K.use(S, F("pack"));
    ok(!r.ok, "빵도 없이 계란부터는 못 올린다");
    ok(S.pack.errors === 1, "순서 틀린 것이 적힌다", S.pack.errors);
    ok(S.hand && S.hand.key === "egg", "손에 그대로 남는다");
  }
  {
    const S = game();
    toGriddle(S, "bread", 0); cookTo(S, 0); slotToPack(S, 0);
    ok(S.pack.base && S.pack.reserve === 1, "빵을 깔면 윗장이 남는다");
    ok(S.hand === null, "손은 비었다");
    const r = K.use(S, F("pack"));
    ok(!r.ok, "계란 없이 윗빵부터는 못 덮는다");
    toGriddle(S, "egg", 0); cookTo(S, 0); slotToPack(S, 0);
    ok(S.pack.egg, "계란이 올라갔다");
    ok(!K.use(S, F("pack")).ok, "속재료 없이도 못 덮는다");
    K.use(S, F("shelf", { ing: "cheese" })); K.use(S, F("pack"));
    ok(S.pack.fills.length === 1, "치즈가 올라갔다");
    K.use(S, F("shelf", { ing: "cheese" }));
    ok(!K.use(S, F("pack")).ok, "같은 재료를 두 번은 못 올린다");
    K.use(S, F("bin"));
    ok(K.use(S, F("pack")).ok && S.pack.top, "이제 윗빵을 덮는다");
  }
  {
    const S = game();
    makeToast(S);
    ok(S.hand && S.hand.kind === "toast", "포장한 토스트가 손에 들렸다");
    ok(S.pack.base === null, "포장대가 비워졌다");
    ok(S.hand.toast.fills.join(",") === "ham,cheese", "속재료가 기록됐다", S.hand.toast.fills);
    ok(S.hand.toast.cookQ === 1, "전부 잘 구웠다", S.hand.toast.cookQ);
  }

  sec("8. 소스");
  {
    const S = game();
    makeToastUpToSauce(S);
    ok(K.focusLabel(S, F("pack")) === null, "소스통 없이는 뿌릴 안내가 없다");
    K.use(S, F("sauce"));
    ok(S.hand.kind === "sauce", "소스통을 들었다");
    ok(K.focusLabel(S, F("pack")) === "길게 눌러 소스 뿌리기", "길게 누르라고 안내한다");
    for (let i = 0; i < 20; i++) K.useHold(S, F("pack"), 1 / 60);
    ok(S.pack.sauce > 0, "누르고 있으면 쌓인다", S.pack.sauce.toFixed(2));
    for (let i = 0; i < 60; i++) K.useHold(S, F("pack"), 1 / 60);
    const q = K.endHold(S);
    ok(q === "sauceGood", "적정량이면 잘 뿌린 것이다", q + " " + S.pack.sauce.toFixed(2));
    ok(S.hand === null, "소스통은 제자리로 돌아간다");
    ok(K.use(S, F("pack")).ok && S.hand.kind === "toast", "이제 포장된다");
  }
  {
    const S = game();
    makeToastUpToSauce(S);
    ok(pour(S, 2.6) === "sauceMuch", "너무 많으면 과다다", S.pack.sauce.toFixed(2));
  }
  {
    const S = game();
    makeToastUpToSauce(S);
    ok(pour(S, 0.6) === "sauceThin", "너무 적으면 부족이다", S.pack.sauce.toFixed(2));
  }
  {
    const S = game();
    makeToastUpToSauce(S);
    K.use(S, F("sauce"));
    K.useHold(S, F("griddle", { slot: 0 }), 0.5);
    ok(S.pack.sauce === 0, "포장대가 아닌 곳에서는 안 나온다");
  }
  function makeToastUpToSauce(S) {
    const order = S.guests[0].order;
    order.grill.forEach((k, i) => { toGriddle(S, k, i); cookTo(S, i); });
    ["bread", "egg"].concat(order.grill.filter(k => k !== "bread" && k !== "egg"))
      .forEach(k => { const i = S.slots.findIndex(s => s && s.key === k); if (i >= 0) slotToPack(S, i); });
    for (const k of order.direct) { K.use(S, F(binOf(k), { ing: k })); K.use(S, F("pack")); }
    K.use(S, F("pack"));
  }

  sec("9. 손님에게 건네기와 채점");
  {
    const S = game("ham");
    makeToast(S);
    const before = S.score;
    const r = K.use(S, F("guest", { gi: 0 }));
    ok(r.ok, "건네진다");
    ok(S.served === 1, "서빙 수가 올라간다");
    ok(S.score > before, "점수가 들어온다", S.score);
    ok(S.score >= 95, "완벽하게 만들면 거의 만점이다", S.score);
    ok(r.extra && r.extra.stars === 5, "별 다섯이다", r.extra && r.extra.stars);
    ok(S.hand === null, "손이 비었다");
    ok(S.guests[0].state === "served", "손님이 받아 갔다");
  }
  {
    const S = game("veg");                   /* 야채계란을 받을 손님 */
    makeToast(S, ORDERS[0]);                 /* 그런데 햄치즈를 만들었다 */
    K.use(S, F("guest", { gi: 0 }));
    ok(S.score < 80, "주문과 다르면 점수가 깎인다", S.score);
    ok(S.served === 1, "그래도 건네지기는 한다");
  }
  {
    const S = game("ham");
    makeToast(S, null, { bake: "early" });
    K.use(S, F("guest", { gi: 0 }));
    ok(S.score < 95 && S.score > 40, "덜 익히면 굽기 점수가 깎인다", S.score);
  }
  {
    const S = game("ham");
    makeToast(S, null, { sauce: 0.4 });
    const s1 = S.score;
    K.use(S, F("guest", { gi: 0 }));
    ok(S.score < 95, "소스가 모자라면 깎인다", S.score);
  }
  {
    const t = { cookQ: 1, fills: ["ham", "cheese"], sauceQ: "good", errors: 0 };
    const r = K.scoreToast(t, ORDERS[0], 1);
    ok(r.cook === CONFIG.scoreCook, "굽기 만점", r.cook);
    ok(r.stack === CONFIG.scoreStack, "재료·순서 만점", r.stack);
    ok(r.sauce === CONFIG.scoreSauce, "소스 만점", r.sauce);
    ok(r.wait === CONFIG.scoreWait, "대기 만점", r.wait);
    ok(r.total === 100, "다 더하면 100 이다", r.total);
    ok(K.scoreToast(t, ORDERS[0], 0).wait === 0, "오래 기다리면 대기 점수가 0 이다");
    ok(K.scoreToast({ ...t, errors: 2 }, ORDERS[0], 1).stack ===
       CONFIG.scoreStack - 2 * CONFIG.stackErrCost, "순서를 틀린 만큼 깎인다");
    ok(K.scoreToast({ ...t, cookQ: 0 }, ORDERS[0], 1).cook === 0, "다 태우면 굽기 0 점");
  }
  ok(K.starsOf(100) === 5 && K.starsOf(80) === 4 && K.starsOf(60) === 3 &&
     K.starsOf(40) === 2 && K.starsOf(10) === 1, "별점 다섯 단계");
  ok(CONFIG.scoreCook + CONFIG.scoreStack + CONFIG.scoreSauce + CONFIG.scoreWait === 100,
     "배점을 더하면 100 이다");

  sec("10. 손님");
  {
    const S = game();
    ok(S.guests.length === 1, "손님 한 명");
    K.addGuest(S); K.addGuest(S);
    ok(S.guests.filter(g => g.state === "waiting").length <= CONFIG.customerMax,
       "카운터에는 둘까지만 선다", S.guests.length);
    ok(S.guests[0].spot !== S.guests[1].spot, "같은 자리에 겹쳐 서지 않는다");
  }
  {
    const S = game("ham", true);
    const g = S.guests[0];
    ok(g.patience === 1, "처음 인내심은 가득");
    K.tick(S, CONFIG.patienceSec * 0.8);
    ok(g.patience < 0.3 && g.mad, "오래 기다리면 화가 난다", g.patience.toFixed(2));
    const ev = K.tick(S, CONFIG.patienceSec * 0.3);
    ok(S.guests.indexOf(g) < 0, "끝내 못 주면 그냥 간다");
    ok(S.lost === 1, "놓친 손님이 세어진다");
    ok(ev.some(e => e.kind === "left"), "갔다고 알려 준다");
  }
  {
    const S = game("ham", true);
    const g = S.guests[0];
    makeToast(S);
    K.use(S, F("guest", { gi: 0 }));
    ok(g.state === "served", "받아 갔다");
    K.tick(S, 2);
    ok(S.guests.indexOf(g) < 0, "받아 간 손님은 떠난다");
  }

  sec("11. 방해 이벤트");
  {
    const S = game();
    S.stock.ham = 0;
    S.needRestock = "ham";
    ok(K.focusLabel(S, F("crate")) === "햄 상자 들기", "창고 상자 안내", K.focusLabel(S, F("crate")));
    K.use(S, F("crate"));
    ok(S.hand && S.hand.kind === "crate", "상자를 들었다");
    const r = K.use(S, F("fridge", { ing: "bread" }));
    ok(!r.ok, "엉뚱한 칸에는 못 채운다");
    ok(K.use(S, F("shelf", { ing: "ham" })).ok, "제 칸에 채운다");
    ok(S.stock.ham === CONFIG.restockAdd, "재고가 찼다", S.stock.ham);
    ok(S.needRestock === null, "채우기가 끝났다");
    ok(S.hand === null, "손이 비었다");
  }
  {
    let sawRush = false, sawRestock = false, sawBoss = false;
    for (let i = 0; i < 80; i++) {
      const S = game();
      S.evCount = 0; S.needRestock = null;
      const ev = fireUntil(S);
      if (!ev) continue;
      if (ev.kind === "rush") sawRush = true;
      if (ev.kind === "restock") sawRestock = true;
      if (ev.kind === "boss") sawBoss = true;
    }
    ok(sawRush && sawRestock && sawBoss, "방해 세 가지가 모두 일어난다",
       [sawRush, sawRestock, sawBoss].join(","));
  }
  function fireUntil(S) {
    for (let i = 0; i < 4000; i++) {
      const ev = K.tick(S, 1 / 60);
      const e = ev.filter(x => x.kind === "event")[0];
      if (e) return e.ev;
    }
    return null;
  }
  {
    const S = game();
    let n = 0;
    for (let i = 0; i < Math.round(CONFIG.daySec * 60); i++) {
      for (const e of K.tick(S, 1 / 60)) if (e.kind === "event") n++;
      if (S.state === "end") break;
    }
    ok(n >= 1 && n <= CONFIG.eventMax, "한 판에 방해가 한두 번 일어난다", n);
  }

  sec("12. 시계와 마무리");
  {
    const S = game();
    ok(S.left === CONFIG.daySec, "영업 시간", S.left);
    ok(CONFIG.daySec === 150, "하루가 150초다");
    ok(CONFIG.clockFrom === 11 && CONFIG.clockTo === 14, "11시에서 14시까지");
    K.tick(S, 10);
    ok(near(S.left, 140, 0.1), "시간이 간다", S.left.toFixed(1));
    S.left = 0.5;
    const ev = K.tick(S, 1);
    ok(S.state === "end", "다 되면 끝난다");
    ok(S.left === 0, "0 에서 멈춘다");
    ok(ev.some(e => e.kind === "end"), "끝났다고 알려 준다");
    const before = S.left;
    K.tick(S, 5);
    ok(S.left === before, "끝난 뒤에는 더 안 간다");
  }
  {
    const S = K.newGame();
    S.state = "play";
    S.clockOn = false;
    K.tick(S, 5);
    ok(S.left === CONFIG.daySec, "시계가 꺼져 있으면 멈춰 있다");
  }

  sec("13. 지금 할 일 안내");
  {
    const S = game();
    ok(/빵/.test(K.todoText(S, TODO)), "처음에는 빵부터", K.todoText(S, TODO));
    K.use(S, F("fridge", { ing: "bread" }));
    ok(/철판/.test(K.todoText(S, TODO)), "들면 철판으로", K.todoText(S, TODO));
    K.use(S, F("griddle", { slot: 0 }));
    K.tick(S, CONFIG.cookSec * CONFIG.goldFrom + 0.05);
    ok(K.todoText(S, TODO) === TODO.flip, "황금이면 뒤집으라고", K.todoText(S, TODO));
    K.use(S, F("griddle", { slot: 0 }));
    ok(K.todoText(S, TODO) === TODO.toPack, "익으면 포장대로", K.todoText(S, TODO));
    slotToPack(S, 0);
    ok(K.todoText(S, TODO) === TODO.stackEgg, "다음은 계란", K.todoText(S, TODO));
  }
  {
    const S = game();
    toGriddle(S, "bread", 0);
    for (let i = 0; i < 3000 && S.slots[0].state === "raw"; i++) K.tick(S, 1 / 60);
    ok(K.todoText(S, TODO) === TODO.binIt, "타면 버리라고 한다", K.todoText(S, TODO));
  }
  {
    const S = game();
    S.needRestock = "ham";
    ok(K.todoText(S, TODO) === TODO.restock, "재료가 떨어지면 채우라고 한다");
  }

  sec("14. 튜토리얼");
  {
    const S = game("ham");
    K.startTutorial(S);
    ok(!!S.tut && S.clockOn === false, "튜토리얼 동안 시계가 멈춘다");
    ok(TUTORIAL.length === 8, "안내가 여덟 걸음이다", TUTORIAL.length);
    ok(TUTORIAL.every(t => STATIONS[t.at]), "안내마다 갈 자리가 있다");
    ok(K.tutStep(S) === 0, "첫 걸음은 냉장고", K.tutStep(S));
    K.use(S, F("fridge", { ing: "bread" }));
    ok(K.tutStep(S) === 1, "들면 철판으로", K.tutStep(S));
    K.use(S, F("griddle", { slot: 0 }));
    ok(K.tutStep(S) === 2, "올리면 다음", K.tutStep(S));
    K.tick(S, CONFIG.cookSec * CONFIG.goldFrom + 0.05);
    ok(K.tutStep(S) === 3, "황금이면 뒤집기 안내", K.tutStep(S));
    K.use(S, F("griddle", { slot: 0 }));
    K.use(S, F("griddle", { slot: 0 }));
    ok(K.tutStep(S) === 4, "집으면 포장대 안내", K.tutStep(S));
    ok(S.left === CONFIG.daySec, "그동안 시계는 그대로", S.left);
  }
  {
    const S = game("ham");
    K.startTutorial(S);
    makeToast(S);
    K.use(S, F("guest", { gi: 0 }));
    ok(S.tut === null, "첫 손님을 보내면 튜토리얼이 끝난다");
    ok(S.clockOn === true, "그때부터 시간이 간다");
  }
  {
    const S = game();
    K.startTutorial(S);
    ok(K.endTutorial(S) === true, "건너뛰면 걷힌다");
    ok(S.clockOn === true, "건너뛰면 시간이 간다");
  }
  {
    /* 배우는 중에 손님이 나가 버리면 뭘 잘못했는지 알 수가 없다 */
    const S = game("ham", true);
    K.startTutorial(S);
    const g = S.guests[0];
    K.tick(S, CONFIG.patienceSec * 1.5);
    ok(g.patience === 1, "튜토리얼 동안 인내심이 줄지 않는다", g.patience);
    ok(S.guests.indexOf(g) >= 0, "튜토리얼 동안 손님이 떠나지 않는다");
    ok(S.lost === 0, "놓친 손님도 없다");
    ok(S.left === CONFIG.daySec, "시계도 그대로다", S.left);
    K.endTutorial(S);
    K.tick(S, CONFIG.patienceSec * 0.5);
    ok(g.patience < 1, "튜토리얼이 끝나면 다시 줄어든다", g.patience.toFixed(2));
    ok(S.clockOn === true, "건너뛰면 바로 시간이 간다");
    ok(K.endTutorial(S) === false, "두 번 걷히지는 않는다");
  }

  sec("15. 등급");
  ok(GRADES.length === 6, "등급이 여섯 단계다");
  for (let i = 1; i < GRADES.length; i++)
    ok(GRADES[i].min < GRADES[i - 1].min, "등급 구간이 내림차순이다 (" + i + ")");
  ok(GRADES[GRADES.length - 1].min === 0, "가장 낮은 등급은 0점부터다");
  ok(K.gradeOf(GRADES, 0).name === "오늘 하루만 하고 그만둘 사람", "0점 등급");
  ok(K.gradeOf(GRADES, 100).name === "수습 3일차", "100점 등급");
  ok(K.gradeOf(GRADES, 200).name === "점심 러시 생존자", "200점 등급");
  ok(K.gradeOf(GRADES, 300).name === "점장이 번호 따간 알바", "300점 등급");
  ok(K.gradeOf(GRADES, 400).name === "철판 앞의 사수", "400점 등급");
  ok(K.gradeOf(GRADES, 99999).name === "본사에서 스카우트 옴", "아주 높은 점수 등급");
  ok(GRADES.every(g => g.say && g.say.length), "등급마다 한마디가 있다");
  /* 150초 안에 닿을 수 있는 점수여야 등급이 뜻을 가진다 */
  ok(GRADES[0].min <= 600, "가장 높은 등급이 한 판에 닿을 수 있는 점수다", GRADES[0].min);
  ok(CONFIG.cookSec > 10, "굽는 시간이 재료를 나르는 시간보다 길다", CONFIG.cookSec);

  sec("16. 도전장");
  {
    const tok = H.makeToken({ nick: "철판장인", score: 940, served: 9, burnt: 1, stars: 4.2 });
    ok(tok.indexOf("v1.") === 0, "토큰에 판 번호가 붙는다");
    ok(!/[+/=]/.test(tok), "주소에 그냥 들어가는 글자만 쓴다");
    ok(tok.length < 120, "링크가 짧다", tok.length);
    const b = H.parseToken(tok);
    ok(b && b.nick === "철판장인", "한글 이름이 돌아온다", b && b.nick);
    ok(b.score === 940 && b.served === 9 && b.burnt === 1, "숫자가 돌아온다");
    ok(H.parseToken("") === null, "빈 토큰은 버린다");
    ok(H.parseToken("v2.abc") === null, "모르는 판 번호는 버린다");
    ok(H.parseToken("v1.!!!!") === null, "깨진 토큰은 버린다");
    ok(H.parseToken(H.makeToken({ nick: "x", score: -5 })) === null, "음수 점수는 버린다");
    const dirty = H.parseToken(H.makeToken({ nick: "<script>abcdefghijklmnop", score: 10 }));
    ok(dirty.nick.indexOf("<") < 0, "이름에서 꺾쇠를 털어 낸다", dirty.nick);
    ok(dirty.nick.length <= 12, "이름은 열두 자까지다");
    ok(H.hashBattle("#battle/" + tok) !== null, "주소 해시에서 읽어 낸다");
    ok(H.hashBattle("#other") === null, "다른 해시는 도전장이 아니다");
    ok(H.hashBattle("") === null, "해시가 없으면 도전장이 아니다");
    ok(/@ccojik\.dh/.test(read("hud.js")), "결과 이미지에 워터마크를 그린다");
  }

  sec("17. 소리와 설정");
  ok(/AudioContext/.test(SRC), "Web Audio 로 소리를 만든다");
  ok(!/\.mp3|\.wav|\.ogg/.test(SRC), "음원 파일을 쓰지 않는다");
  ["pick", "place", "flip", "sauce", "bell", "burn", "serve", "step"].forEach(k =>
    ok(new RegExp("\\b" + k + ":").test(read("hud.js")), "효과음 " + k + " 가 있다"));
  ok(/sizzle/.test(read("hud.js")) && /sizzle\(/.test(read("game.js")),
     "철판 지글거림이 거리에 따라 달라진다");
  ["daySec", "walk", "run", "eyeH", "cookSec", "goldFrom", "goldTo",
   "sauceFrom", "customerEvery", "patienceSec", "reach", "hFov"].forEach(k =>
    ok(CONFIG[k] !== undefined, "CONFIG 에 " + k + " 가 있다"));
  ok(CONFIG.goldFrom < CONFIG.goldTo && CONFIG.goldTo < CONFIG.burnAt, "황금 구간이 타기 전이다");
  ok(CONFIG.sauceFrom < CONFIG.sauceTo, "소스 적정 구간이 말이 된다");
  ok(/try\s*{\s*return localStorage/.test(read("hud.js")), "localStorage 를 try 로 감쌌다");

  sec("18. 한 판을 통째로");
  {
    const S = game("ham", true);
    let made = 0;
    for (let round = 0; round < 4; round++) {
      if (!S.guests.filter(g => g.state === "waiting").length) K.addGuest(S, "ham");
      const g = S.guests.filter(x => x.state === "waiting")[0];
      makeToast(S, g.order);
      K.use(S, F("guest", { gi: S.guests.indexOf(g) }));
      made++;
      K.tick(S, 2);
    }
    ok(made === 4, "네 개를 이어서 만든다");
    ok(S.served === 4, "네 번 서빙했다", S.served);
    ok(S.score > 350, "점수가 쌓인다", S.score);
    ok(K.avgStars(S) >= 4, "평균 별점이 높다", K.avgStars(S).toFixed(1));
    ok(S.stock.bread === CONFIG.stock0 - 4, "빵 재고가 넷 줄었다", S.stock.bread);
    ok(S.burnt === 0, "하나도 안 탔다");
  }
  {
    /* 재고가 바닥나면 창고에서 채워야 한다 — 이벤트가 아니어도 */
    const S = game("ham", true);
    S.stock.bread = 1;
    K.use(S, F("fridge", { ing: "bread" }));
    K.use(S, F("bin"));
    ok(S.stock.bread === 0, "마지막 하나를 썼다");
    ok(!K.use(S, F("fridge", { ing: "bread" })).ok, "그 다음에는 못 집는다");
    ok(K.emptyIng(S) === "bread", "빵이 바닥난 걸 안다", K.emptyIng(S));
    ok(K.focusLabel(S, F("crate")) === "빵 상자 들기",
       "이벤트가 아니어도 창고 상자가 열린다", K.focusLabel(S, F("crate")));
    K.use(S, F("crate"));
    K.use(S, F("fridge", { ing: "bread" }));
    ok(S.stock.bread === CONFIG.restockAdd, "채워진다", S.stock.bread);
    ok(K.emptyIng(S) === null, "이제 바닥난 칸이 없다");
    ok(!K.use(S, F("crate")).ok, "채울 게 없으면 상자를 안 든다");
  }

  console.log("\n" + (fail ? "실패 " + fail + " / " : "전부 통과 ") + "(" + (pass + fail) + ")");
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log("터짐: " + (e && e.stack ? e.stack : e)); process.exit(1); });
