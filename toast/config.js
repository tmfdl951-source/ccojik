/* ============================================================
   꼬직 · 토스트 알바 — 설정 한 곳
   ============================================================
   밸런스 값(CONFIG), 가게 치수(ROOM·STATIONS), 에셋 연결
   (ASSET_MAP), 문구(LINES·GRADES·TODO)를 전부 여기 모은다.
   게임 규칙은 kitchen.js, 그림은 world.js, 화면은 hud.js 다.

   좌표는 미터. 가게는 x -4..+4, z -3..+3, 바닥이 y=0.
   북쪽이 -z(재료·철판), 남쪽이 +z(카운터·손님).
   ============================================================ */

export const CONFIG = {
  /* --- 하루 --- */
  daySec: 150,              /* 한 판 길이(초) */
  clockFrom: 11, clockTo: 14,   /* 화면 위 시계가 흐르는 구간 */

  /* --- 걷기 ---
     한 개를 만드는 데 49m 를 걷는다(재료 세 번, 포장대 세 번,
     소스, 카운터). 2.7 m/s 로는 첫 서빙이 60초를 넘겼다. */
  walk: 3.2,                /* m/s */
  run: 4.6,
  accel: 16,                /* 미끄러짐 없이 바로 서게 */
  eyeH: 1.5,                /* 눈높이 */
  bobAmp: 0.035,            /* 걸을 때 위아래 흔들림 */
  bobRate: 9,
  playerR: 0.34,            /* 몸 반지름 — 벽·가구 충돌 */
  lookPC: 0.0022,           /* 마우스 감도 */
  lookTouch: 0.0045,        /* 드래그 감도 */
  reach: 1.8,               /* 조준점이 닿는 거리 */
  hFov: 48,                 /* 가로 시야각(도). 세로 각은 화면 비율에서 끌어낸다 */

  /* --- 굽기 ---
     재료 셋을 냉장고·선반에서 날라 철판에 올리는 데만 7초쯤 걸린다.
     굽는 시간이 그보다 짧으면 셋째를 올리기 전에 첫째가 타 버려서
     "굽는 동안 다른 걸 가지러 간다"가 성립하지 않는다. */
  cookSec: 13,              /* 0에서 1까지 */
  goldFrom: 0.50,           /* 황금 구간 */
  goldTo: 0.78,
  burnAt: 1.0,              /* 넘기면 탄다 */
  underQ: 0.45,             /* 덜 익은 것의 점수 비율 */

  /* --- 소스 --- */
  sauceSec: 1.8,            /* 길게 눌러 가득 차는 시간 */
  sauceFrom: 0.55,          /* 적정 구간 */
  sauceTo: 0.92,

  /* --- 손님 ---
     한 개를 내보내는 데 28초쯤 걸린다. 그보다 빨리 들어오게 두면
     만드는 족족 놓쳐서, 잘해도 받은 손님보다 놓친 손님이 많아진다.
     줄 뒤에 선 사람은 두 번 분량을 기다리므로 인내심은 그보다 길게. */
  customerEvery: 30,        /* 새 손님 간격 */
  customerMax: 2,           /* 카운터에 동시에 설 수 있는 수 */
  patienceSec: 75,          /* 인내심이 바닥나는 데 걸리는 시간 */

  /* --- 재료 --- */
  stock0: 5,                /* 칸마다 처음 개수 */
  restockAdd: 5,            /* 창고 상자로 채우는 양 */

  /* --- 방해 --- */
  eventFrom: 32, eventGap: 46, eventMax: 2,

  /* --- 채점 (합 100) --- */
  scoreCook: 40, scoreStack: 30, scoreSauce: 20, scoreWait: 10,
  stackErrCost: 10,         /* 순서 틀린 한 번당 */

  /* --- 그 밖 --- */
  subSec: 2.6,              /* 혼잣말 한 줄이 남아 있는 시간 */
  maxPixelRatio: 2,
};

/* ============================================================
   가게
   ============================================================ */
/* 홀(손님이 앉는 자리)은 그대로 두고 주방만 바짝 줄였다.
   한 개를 만드는 데 47m 를 걷던 것이 주방이 너무 넓었던 탓이다.
   방은 가운데가 0 이 아니라 cz 만큼 남쪽으로 밀려 있다 —
   북쪽 벽이 주방 바로 뒤에 붙어야 빈 바닥이 안 생긴다.
     주방 z -2.3 .. 1.85,  홀 z 2.35 .. 4.5 (전과 같음) */
export const ROOM = { w: 8, d: 6.8, h: 2.8, cz: 1.1 };

/* cx,cz = 가운데, w/h/d = 가로/높이/깊이, y 는 바닥부터.
   at = 그 앞에 서는 자리(튜토리얼 화살표와 안내가 쓴다).
   ------------------------------------------------------------
   동선 설계: 가장 자주 오가는 길이 가장 짧아야 한다.
     철판 <-> 포장대  다섯 번   -> 2.0m
     냉장고 <-> 철판  네 번     -> 2.5m
     선반  <-> 철판   두 번     -> 1.2m
   선반·소스대·포장대를 동쪽 벽에 한 줄로 세워 포장 동선을 묶었다. */
export const STATIONS = {
  fridge:  { name: "냉장고",   cx: -1.20, cz: -1.80, w: 1.4, h: 1.9,  d: 0.8, at: [-1.20, -0.70] },
  griddle: { name: "철판",     cx:  1.30, cz: -1.70, w: 1.8, h: 0.95, d: 1.0, at: [ 1.30, -0.60] },
  /* 3단 선반. 칸을 옆으로 늘어놓으면 비스듬히 볼 때 앞 칸이 뒤를
     가려서 햄을 겨눠도 치즈가 집힌다. 위아래로 나누면 안 겹친다. */
  shelf:   { name: "선반",     cx:  3.20, cz: -1.30, w: 0.9, h: 1.6,  d: 0.7, at: [ 2.35, -0.60],
             tiers: [0.55, 1.00, 1.45] },
  sauce:   { name: "소스대",   cx:  3.20, cz: -0.10, w: 0.8, h: 1.00, d: 0.9, at: [ 2.30, -0.10] },
  pack:    { name: "포장대",   cx:  3.20, cz:  1.10, w: 0.8, h: 0.95, d: 1.0, at: [ 2.30,  1.10] },
  /* 카운터는 주방 폭을 거의 막는다 — 양 끝 틈이 사람 폭보다
     좁아야 홀로 걸어 나가지 못한다 */
  counter: { name: "카운터",   cx:  0.00, cz:  2.10, w: 7.4, h: 1.10, d: 0.5, at: [ 0.00,  1.30] },
  bin:     { name: "쓰레기통", cx: -3.40, cz: -0.60, w: 0.6, h: 0.9,  d: 0.6, at: [-2.60, -0.60] },
  crate:   { name: "창고 상자", cx: -3.40, cz:  0.90, w: 0.7, h: 0.7, d: 0.8, at: [-2.60,  0.90] },
};

/* yaw 0 은 -z, 곧 재료와 철판이 있는 북쪽을 본다.
   조리대가 눈높이보다 낮으니 처음부터 조금 숙이고 본다. */
export const START = { x: 0, z: 0.25, yaw: 0, pitch: -0.2 };

/* 철판 굽는 자리 3칸 */
export const GRIDDLE_SLOTS = [
  { x: 0.75, z: -1.70 },
  { x: 1.30, z: -1.70 },
  { x: 1.85, z: -1.70 },
];

/* 손님이 서는 자리 */
/* 너무 벌려 놓으면 카운터 앞에서 한 사람씩만 보인다 */
export const GUEST_SPOTS = [
  { x: -0.45, z: 2.62 },
  { x:  0.65, z: 2.62 },
];

/* 냉장고·선반의 어느 칸에 무엇이 들었나 */
export const BINS = [
  { ing: "bread",   at: "fridge", i: 0 },
  { ing: "egg",     at: "fridge", i: 1 },
  { ing: "ham",     at: "shelf",  i: 0 },
  { ing: "cheese",  at: "shelf",  i: 1 },
  { ing: "cabbage", at: "shelf",  i: 2 },
];

/* ============================================================
   재료
   ============================================================
   철판에 올려 굽는 것과, 바로 포장대로 가는 것을 나눈다.
   철판은 3칸뿐이라 굽는 재료를 셋으로 묶어야 한 번에 돌아간다.
   치즈는 뜨거운 빵 위에서 녹고 양배추는 생으로 넣는다. */
export const ING = {
  bread:   { name: "빵",     grill: true,  n: 2, color: 0xE8C98A },
  egg:     { name: "계란",   grill: true,  n: 1, color: 0xF6D45C },
  ham:     { name: "햄",     grill: true,  n: 1, color: 0xF0918C },
  cheese:  { name: "치즈",   grill: false, n: 1, color: 0xFFD45C },
  cabbage: { name: "양배추", grill: false, n: 1, color: 0xAEDC90 },
};

export const ORDERS = [
  { key: "ham", name: "햄치즈",   grill: ["bread", "egg", "ham"], direct: ["cheese"] },
  { key: "veg", name: "야채계란", grill: ["bread", "egg"],        direct: ["cabbage"] },
  { key: "all", name: "전부 다",  grill: ["bread", "egg", "ham"], direct: ["cheese", "cabbage"] },
];

/* ============================================================
   에셋 연결 — 파일만 바꾸면 교체된다
   ============================================================
   img 를 적으면 빌보드(세워 놓는 판)로 세우고, 없으면 color 로
   단색 박스를 만든다. 나중에 3D 모델이 생기면 같은 자리에
   model: "assets/griddle.glb" 를 적고 world.js 가 그걸 먼저 본다.
   원본 PNG(assets/toast-ingredients/)는 그대로 두고, 게임은
   512px 로 줄이고 알파 가장자리를 정리한 assets/ing/ 만 읽는다. */
export const ASSET_MAP = {
  bread:   { img: "assets/ing/bread.webp",      size: 0.34 },
  egg:     { img: "assets/ing/egg-cooked.webp", size: 0.34 },
  ham:     { img: "assets/ing/ham.webp",        size: 0.32 },
  cheese:  { img: "assets/ing/cheese.webp",     size: 0.30 },
  cabbage: { img: "assets/ing/cabbage.webp",    size: 0.34 },
  sauceMark: { img: "assets/ing/sauce.webp",    size: 0.30 },
  butter:  { img: "assets/ing/butter.webp",     size: 0.22 },

  guestA:      { img: "assets/opt/ppaguli.webp",      size: 1.62 },
  guestAHappy: { img: "assets/opt/ppaguli_grin.webp", size: 1.62 },
  guestB:      { img: "assets/opt/eunha.webp",        size: 1.55 },
  guestBHappy: { img: "assets/opt/eunha_happy.webp",  size: 1.55 },

  /* 3D 모델이 없는 것들 — 단색 박스로 세운다 */
  wall:    { color: 0xF0EDE6 },
  floor:   { color: 0xC8BCA8 },
  fridge:  { color: 0xDFE3E6 },
  shelf:   { color: 0xC9A97C },
  griddle: { color: 0x4A443E },
  sauce:   { color: 0xC9A97C },
  pack:    { color: 0xC9A97C },
  counter: { color: 0xC9A97C },
  bin:     { color: 0x6E756F },
  crate:   { color: 0xB08A5A },
  /* 내 두 팔. 소매는 유니폼, 장갑은 비닐.
     팔 모델이 생기면 여기에 model 을 적으면 된다. */
  armSleeve: { color: 0x4F5B62 },
  armGlove:  { color: 0xE8ECEA },
};

/* ============================================================
   문구 — 고치기 쉽게 한곳에
   ============================================================ */
export const LINES = {
  open:     ["다 쳐내줄게 얼마든지", "오늘도 점심 러시다"],
  pick:     ["이거 가져가고"],
  onGrill:  ["올렸고"],
  gold:     ["색 딱 좋다", "이 맛에 뒤집지"],
  early:    ["아직 흰데 그냥 가자"],
  burn:     ["아 탔다", "이건 내가 먹어야지"],
  binned:   ["버리고 다시"],
  wrongOrder: ["순서가 틀렸다", "빵부터 깔아야지"],
  wrongIng: ["어 이거 주문에 없는데"],
  sauceGood: ["소스 양 딱 좋다"],
  sauceMuch: ["소스 많이 나갔는데 서비스라고 하자"],
  sauceThin: ["소스가 좀 적나"],
  wrapped:  ["포장 끝", "나갑니다"],
  served:   ["맛있게 드세요", "다음 주문이요"],
  guestIn:  ["어서 오세요"],
  guestMad: ["죄송합니다 금방 나와요"],
  empty:    ["재료 떨어졌다"],
  restock:  ["다시 채웠다"],
  boss:     ["네 지금 나갑니다", "알겠습니다 점장님"],
  rush:     ["한꺼번에 오면 어쩌라고"],
  handFull: ["손이 하나뿐인데"],
};

/* 받침이 있으면 앞엣것, 없으면 뒤엣것 — "빵 을(를)" 같은 글자를 안 쓰려고 */
export function josa(word, pair) {
  const s = String(word);
  const c = s.charCodeAt(s.length - 1);
  const has = (c >= 0xAC00 && c <= 0xD7A3) ? (c - 0xAC00) % 28 !== 0 : true;
  return s + (has ? pair[0] : pair[1]);
}

/* 하단 가운데 '지금 할 일' 한 줄 */
export const TODO = {
  needGrill: (n) => josa(n, "을를") + " 꺼내 철판에 올리자",
  flip: "빵이 황금색이다. 뒤집자",
  burning: "타고 있다",
  binIt: "탄 건 쓰레기통에 버리자",
  toPack: "익은 걸 포장대로 옮기자",
  stackBase: "포장대에 빵부터 깔자",
  stackEgg: "계란을 올리자",
  stackFill: (n) => josa(n, "을를") + " 올리자",
  stackTop: "윗빵을 덮자",
  sauce: "소스대에서 소스통을 들고 오자",
  pour: "소스통을 길게 눌러 뿌리자",
  wrap: "포장지로 싸자",
  serve: "손님에게 가져다주자",
  wait: "손님을 기다리자",
  restock: "창고 상자에서 재료를 채우자",
};

/* 구간은 실제로 나오는 점수에 맞춰 잡았다. 150초에 한 번 왕복이
   25초쯤이라 아무리 잘해도 여섯 개 남짓, 곧 600점 언저리가 천장이다.
   1000점 같은 구간을 두면 위 두 등급은 아무도 못 본다.
   자동으로 돌린 한 판이 150~250점(2~3개)이었다. 사람이 뛰어다니면
   네다섯 개는 되므로 위 두 칸이 "잘했다"에 걸린다. */
export const GRADES = [
  { min: 450, name: "본사에서 스카우트 옴",
    say: "이 친구 내가 키웠다고 말하고 다닐 거야." },
  { min: 400, name: "철판 앞의 사수",
    say: "선배 손 빠른 거 보고 배웠어요." },
  { min: 300, name: "점장이 번호 따간 알바",
    say: "내일도 나와라. 시급 올려줄게." },
  { min: 200, name: "점심 러시 생존자",
    say: "살아남으셨네요. 저는 울었어요." },
  { min: 100, name: "수습 3일차",
    say: "아직은 봐준다. 아직은." },
  { min: 0, name: "오늘 하루만 하고 그만둘 사람",
    say: "그래도 내일은 나올 거지?" },
];

/* 튜토리얼 — 첫 토스트 한 개를 끝까지 */
export const TUTORIAL = [
  { at: "fridge",  say: "냉장고로 가서 빵을 꺼내세요" },
  { at: "griddle", say: "철판에 올리세요" },
  { at: "fridge",  say: "계란도 꺼내 철판에 올리세요" },
  { at: "griddle", say: "황금색일 때 뒤집으세요" },
  { at: "pack",    say: "익은 것을 포장대로 옮겨 쌓으세요" },
  { at: "sauce",   say: "소스통을 들고 오세요" },
  { at: "pack",    say: "길게 눌러 소스를 뿌리고 포장하세요" },
  { at: "counter", say: "손님에게 가져다주세요" },
];

export const BATTLE = {
  base: "https://tmfdl951-source.github.io/ccojik/toast/",
  title: "나보다 빨리 쳐낼 수 있어?",
  nickMax: 12,
};

export const KEY = { nick: "toast_nick", mute: "toastMuted", tut: "toastTutDone3d" };
