/* 앱 상태 + localStorage 저장 */
(function (DESK) {
  'use strict';

  const KEY = 'ccojik-desk-v1';

  const SCHEMA_VERSION = 15;
  const CCOJIK_LINK = {id:'link-ccojik',name:'꼬직',url:'https://www.instagram.com/ccojik.dh/',pinned:false};

  // 기본 캐릭터도 최애 프로필 하나로 다룬다 — 이름/한마디를 똑같이 쓸 수 있게.
  // originalImageId 가 null 이면 시간/월급일에 따라 바뀌는 기본 캐릭터 그림을 쓴다.
  // 값은 'fav-dog' 그대로 둔다 — 이미 저장된 activeFavoriteId 가 이 문자열이라
  // 바꾸면 쓰던 사람의 기본 캐릭터 선택이 끊긴다.
  const BASE_ID = 'fav-dog';
  const BASE_NAME = '꼬직 기본';
  const OLD_BASE_NAME = '꼬직';

  function blankFavorite(extra) {
    return {
      id: 'fav-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: '',
      // 올린 원본과 배경을 지운 결과를 따로 들고 있는다 — 언제든 되돌릴 수 있게
      originalImageId: null,
      processedImageId: null,   // 자동 배경 제거 결과
      editedImageId: null,      // 부분 복구로 손본 결과
      activeVersion: 'original',  // original | processed | edited
      accentColor: '',          // 비어 있으면 테마 색을 쓴다
      showName: true,
      quotes: [],
      quoteMode: 'daily',       // first | launch | daily
      createdAt: Date.now(),
      ...(extra || {}),
    };
  }

  // Creator-selected first-run appearance. Existing stored settings are never overwritten.
  const FIRST_RUN_APPEARANCE = {
  "theme": "mocha",
  "home": {
    "order": [
      "work",
      "translator",
      "photo",
      "calendar",
      "clip",
      "dday",
      "memo",
      "todo",
      "timer",
      "calc",
      "theme",
      "settings",
      "shortcuts",
      "lunch"
    ],
    "dock": [
      "calendar",
      "memo",
      "settings",
      "timer"
    ],
    "positions": {
      "work": {
        "col": 1,
        "row": 1
      },
      "translator": {
        "col": 2,
        "row": 3
      },
      "photo": {
        "col": 3,
        "row": 3
      },
      "clip": {
        "col": 1,
        "row": 3
      },
      "dday": {
        "col": 2,
        "row": 4
      },
      "todo": {
        "col": 3,
        "row": 2
      },
      "calc": {
        "col": 1,
        "row": 4
      },
      "theme": {
        "col": 4,
        "row": 2
      },
      "shortcuts": {
        "col": 3,
        "row": 1
      },
      "lunch": {
        "col": 4,
        "row": 1
      }
    },
    "sizes": {
      "photo": "square"
    },
    "iconScales": {
      "todo": 1.15,
      "dday": 1.15,
      "calc": 1
    },
    "icons": {
      "calendar": "preset-v1-calendar",
      "clip": "preset-v1-clip",
      "dday": "preset-v1-dday",
      "timer": "preset-v1-calendar",
      "calc": "preset-v1-calc",
      "todo": "preset-v1-todo",
      "memo": "preset-v1-memo",
      "theme": "preset-v1-theme",
      "settings": "preset-v1-settings",
      "translator": "preset-v1-translator",
      "shortcuts": "preset-v1-shortcuts",
      "lunch": "preset-v1-lunch"
    },
    "iconOriginals": {},
    "iconAuto": true,
    "iconSet": "soft",
    "photoFrame": "none",
    "photoId": null,
    "photoOriginalId": null,
    "wallpaperId": "preset-v1-wallpaper",
    "background": "#f5f5f3",
    "wallpaperFit": "cover",
    "wallpaperVeil": 0
  },
  "characterSettings": {
    "type": "favorite",
    "scale": 1,
    "offsetX": 0,
    "offsetY": 0
  },
  "favorite": {
    "name": "꼬직 기본",
    "showName": true,
    "accentColor": "#d0e6f2",
    "imageId": null
  },
  "favoriteSettings": {
    "decoration": "heart",
    "decorationLevel": "few"
  }
};

  const DEFAULTS = {
    schemaVersion: SCHEMA_VERSION,
    onboarded: false,
    theme: 'mono',
    home: { order: ['work','shortcuts','lunch','todo','theme','clip','translator','photo','calc','dday','calendar','memo','settings','timer'], dock: ['calendar','memo','settings','timer'], positions: {work:{col:1,row:1},shortcuts:{col:3,row:1},lunch:{col:4,row:1},todo:{col:3,row:2},theme:{col:4,row:2},clip:{col:1,row:3},translator:{col:2,row:3},photo:{col:3,row:3},calc:{col:1,row:4},dday:{col:2,row:4}}, sizes: {}, iconScales: {}, icons: {}, iconOriginals: {}, iconAuto: true, iconSet: 'soft', photoFrame: 'none', photoId: null, photoOriginalId: null, wallpaperId: null, background: '#f5f5f3', wallpaperFit: 'cover', wallpaperVeil: 0 },
    tools: { memos: [], activeMemoId: null, todos: [], timer: { duration: 1500, remaining: 1500, deadline: null }, shortcuts: [{...CCOJIK_LINK}], lunch: { menus: ['김치찌개','돈까스','비빔밥','제육볶음','국밥','쌀국수','햄버거','샐러드'], last: '' } },
    // taxMode 는 입력한 월급이 세전인지 세후인지를 기록한다 (금액 자체는 그대로 쓴다)
    salary: { monthly: 3000000, workDays: 21, payday: 25, taxMode: 'gross' },
    work: { start: '09:00', end: '18:00', lunchStart: '12:00', lunchEnd: '13:00' },
    // 접기 상태는 기억한다. 처음 쓰는 사람은 펼친 화면으로 시작.
    widgetMode: 'full',              // full | collapsed
    // 캐릭터 표시 여부 + 크기/위치. 위치는 최애가 바뀌어도 그대로 쓴다(PART 40)
    characterSettings: { type: 'favorite', scale: 1, offsetX: 0, offsetY: 0 },
    // 최애 프로필. [0] 은 항상 기본 캐릭터
    favorites: [blankFavorite({ id: BASE_ID, name: BASE_NAME, createdAt: 0 })],
    favoriteSettings: {
      activeFavoriteId: BASE_ID,
      rotationMode: 'fixed',           // fixed | launch | daily
      daily: { date: '', favoriteId: '' },
      dailyQuote: { date: '', favoriteId: '', index: 0 },
      decoration: 'none',              // none | heart | star | ribbon | ticket
      decorationLevel: 'few',          // none | few | normal
      cutEngine: 'auto',
      cutQuality: 'fast',              // fast | fine — 배경 제거 처리 방식
      cutStrength: 'normal',           // soft | normal | hard — 배경 제거 강도
      pendingImport: false,            // 옛 업로드 이미지를 최애로 옮겨야 하는지
    },
    // D-Day: { id, title, date, icon, showOnHome }
    ddays: [],
    // 연차: 연도별 { total, entries:[{id,date,type}] }
    leaveByYear: {},
    translator: { relation: '상사', intent: '자동', tone: 'soft' },
    clipboardMonth: '',
    clipboard: [],
  };

  const SEED_CLIPS = [
    { text: '확인 부탁드립니다.', category: '보고', favorite: true },
    { text: '말씀주신 건 반영해서 다시 공유드리겠습니다.', category: '보고', favorite: false },
    { text: '내용 확인 후 회신드리겠습니다.', category: '메일', favorite: false },
    { text: '지금 자리 비웠습니다. 확인하고 바로 연락드릴게요.', category: '메신저', favorite: false },
    { text: '해당 일정은 참석이 어려울 것 같습니다.', category: '일정', favorite: false },
  ];

  /** 저장본의 최애 하나를 지금 모양으로 맞춘다 (빠진 칸 채우기 + v3 imageId 옮기기) */
  function normalizeFavorite(fav) {
    const out = { ...blankFavorite({ id: fav.id, createdAt: fav.createdAt }), ...fav };
    // v6 까지 기본 캐릭터 이름은 '꼬직' 이었다. 직접 고쳐 둔 이름은 그대로 둔다.
    if (out.id === BASE_ID && out.name === OLD_BASE_NAME) out.name = BASE_NAME;
    // v3 까지는 이미지가 한 장뿐이었다 — 그 한 장이 원본이 된다
    if (out.imageId && !out.originalImageId) out.originalImageId = out.imageId;
    delete out.imageId;
    if (!out.processedImageId) out.processedImageId = null;
    if (!out.editedImageId) out.editedImageId = null;
    // 가리키는 이미지가 없으면 원본으로 되돌린다
    if (out.activeVersion === 'edited' && !out.editedImageId) {
      out.activeVersion = out.processedImageId ? 'processed' : 'original';
    }
    if (out.activeVersion === 'processed' && !out.processedImageId) out.activeVersion = 'original';
    if (['original', 'processed', 'edited'].indexOf(out.activeVersion) === -1) {
      out.activeVersion = 'original';
    }
    // v4 까지 있던 프레임(포토카드/폴라로이드/아크릴) 값은 더 이상 쓰지 않는다.
    // 저장본에 남아 있어도 조용히 버린다 — 읽다가 깨지지 않게.
    ['frameType', 'frameVariant', 'polaroidCaption', 'polaroidRotation', 'acrylicBase']
      .forEach((k) => { delete out[k]; });
    return out;
  }

  function monthKey(date) {
    const d = date || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  function makeId() {
    return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function seedClipboard() {
    const now = Date.now();
    return SEED_CLIPS.map((item, i) => ({
      id: makeId(),
      text: item.text,
      category: item.category,
      favorite: item.favorite,
      useCount: 0,
      createdAt: now + i,
    }));
  }

  // 저장된 값이 일부만 있어도 기본값과 합쳐 쓴다
  function shortcutUrl(value) {
    const raw=typeof value==='string'?value.trim():'';
    if(!raw||raw.length>2048||/\s/.test(raw))return null;
    try {
      const url=new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw)?raw:'https://'+raw);
      return ['http:','https:'].includes(url.protocol)&&url.hostname&&!url.username&&!url.password?url.href:null;
    } catch (_) {return null;}
  }
  function normalizeShortcuts(raw) {
    const seen=new Set(), result=[];
    for(const item of Array.isArray(raw)?raw:[]) {
      if(!item||typeof item.id!=='string'||!/^link-[a-z0-9-]{1,80}$/.test(item.id)||seen.has(item.id))continue;
      const name=typeof item.name==='string'?item.name.trim().slice(0,30):'',url=shortcutUrl(item.url);
      if(!name||!url)continue;
      seen.add(item.id);result.push({id:item.id,name,url,pinned:item.pinned===true});
      if(result.length>=30)break;
    }
    return result;
  }
  function merge(saved) {
    const base = JSON.parse(JSON.stringify(DEFAULTS));
    if (!saved || typeof saved !== 'object') {
      const preset=JSON.parse(JSON.stringify(FIRST_RUN_APPEARANCE));
      base.theme=preset.theme;
      base.home=preset.home;
      base.characterSettings={...base.characterSettings,...preset.characterSettings};
      base.favoriteSettings={...base.favoriteSettings,...preset.favoriteSettings};
      if(preset.favorite){
        const {imageId,...appearance}=preset.favorite;
        Object.assign(base.favorites[0],appearance);
        if(imageId)base.favorites[0].originalImageId=imageId;
      }
      return base;
    }
    const next = {
      ...base,
      ...saved,
      salary: { ...base.salary, ...(saved.salary || {}) },
      work: { ...base.work, ...(saved.work || {}) },
      characterSettings: { ...base.characterSettings, ...(saved.characterSettings || {}) },
      // 저장본이 깨져 있어도(빈 칸, 잘린 객체) 화면이 죽지 않게 걸러낸다
      favorites: Array.isArray(saved.favorites)
        ? saved.favorites.filter((f) => f && typeof f === 'object' && f.id).map(normalizeFavorite)
        : base.favorites,
      favoriteSettings: {
        ...base.favoriteSettings,
        ...(saved.favoriteSettings || {}),
        daily: { ...base.favoriteSettings.daily, ...((saved.favoriteSettings || {}).daily || {}) },
        dailyQuote: {
          ...base.favoriteSettings.dailyQuote,
          ...((saved.favoriteSettings || {}).dailyQuote || {}),
        },
      },
      ddays: Array.isArray(saved.ddays) ? saved.ddays : base.ddays,
      leaveByYear: saved.leaveByYear && typeof saved.leaveByYear === 'object'
        ? saved.leaveByYear : base.leaveByYear,
      translator: { ...base.translator, ...(saved.translator || {}) },
      clipboard: Array.isArray(saved.clipboard) ? saved.clipboard : base.clipboard,
    };
    const validTime=x=>typeof x==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
    const finiteNumber=(v,lo,hi,fallback)=>typeof v==='number'&&Number.isFinite(v)?Math.min(hi,Math.max(lo,Math.round(v))):fallback;
    next.salary.monthly=finiteNumber(next.salary.monthly,0,Number.MAX_SAFE_INTEGER,base.salary.monthly);
    next.salary.workDays=finiteNumber(next.salary.workDays,1,31,base.salary.workDays);
    next.salary.payday=finiteNumber(next.salary.payday,1,31,base.salary.payday);
    if(!['gross','net'].includes(next.salary.taxMode))next.salary.taxMode=base.salary.taxMode;
    for(const k of ['start','end','lunchStart','lunchEnd'])if(!validTime(next.work[k]))next.work[k]=base.work[k];
    if(next.work.end<=next.work.start){next.work.start=base.work.start;next.work.end=base.work.end;}
    if(next.work.lunchEnd<next.work.lunchStart){next.work.lunchStart='00:00';next.work.lunchEnd='00:00';}
    if(!['full','collapsed'].includes(next.widgetMode))next.widgetMode='full';
    const t = saved.tools || {};
    const shortcuts = normalizeShortcuts(Array.isArray(t.shortcuts) ? t.shortcuts : base.tools.shortcuts);
    if ((saved.schemaVersion || 0) < 13 && shortcuts.length < 30 && !shortcuts.some(x=>x.url.replace(/\/$/,'')===CCOJIK_LINK.url.replace(/\/$/,'') || x.id===CCOJIK_LINK.id)) shortcuts.push({...CCOJIK_LINK});
    const allIds = [...base.home.order,...shortcuts.map(x=>x.id)];
    const pinnedIds = [...base.home.order,...shortcuts.filter(x=>x.pinned).map(x=>x.id)];
    const h = saved.home && typeof saved.home === 'object' ? saved.home : {};
    const order = Array.isArray(h.order) ? h.order.filter(id => pinnedIds.includes(id)) : [];
    next.home = { ...base.home, ...h, order: [...new Set([...order, ...pinnedIds])],
      icons: Object.fromEntries(Object.entries(h.icons || {}).filter(([id, value]) => allIds.includes(id) && typeof value === 'string')) };
    next.home.iconOriginals = Object.fromEntries(Object.entries(h.iconOriginals || {}).filter(([id,value]) => next.home.icons[id] && typeof value === 'string'));
    next.home.iconAuto = h.iconAuto !== false;
    next.home.dock = [...new Set((Array.isArray(h.dock) ? h.dock : base.home.dock).filter(id => pinnedIds.includes(id) && !isWidget(id)))].slice(0,4);
    next.home.positions = Object.fromEntries(Object.entries(h.positions || {}).filter(([id,p]) => pinnedIds.includes(id) && p && Number.isInteger(p.col) && p.col>=1 && p.col<=4 && Number.isInteger(p.row) && p.row>=1 && p.row<=30));
    next.home.sizes = Object.fromEntries(Object.entries(h.sizes || {}).filter(([id,v]) => isWidget(id) && Object.hasOwn(WIDGET_SIZES,v)));
    next.home.iconScales = Object.fromEntries(Object.entries(h.iconScales || {}).filter(([id,v]) => allIds.includes(id) && !isWidget(id) && [0.75,1,1.15].includes(v)));

    if (!['soft','ink','outline'].includes(next.home.iconSet)) next.home.iconSet = 'soft';
    if (!['none','heart','flower','circle','polaroid','photocard'].includes(next.home.photoFrame)) next.home.photoFrame = 'none';
    if (!/^#[0-9a-f]{6}$/i.test(next.home.background)) next.home.background = base.home.background;
    if (!['cover','contain'].includes(next.home.wallpaperFit)) next.home.wallpaperFit = 'cover';
    if (!Number.isFinite(next.home.wallpaperVeil)) next.home.wallpaperVeil = 0;
    next.home.wallpaperVeil = Math.min(60,Math.max(0,Math.round(next.home.wallpaperVeil)));
    for (const key of ['photoId','photoOriginalId','wallpaperId']) if (typeof next.home[key] !== 'string') next.home[key] = null;
    const menus = Array.isArray(t.lunch?.menus) ? [...new Set(t.lunch.menus.filter(x=>typeof x==='string').map(x=>x.trim().slice(0,30)).filter(Boolean))].slice(0,24) : base.tools.lunch.menus;
    // v15: migrate the previous single memo exactly once. An empty new array
    // is intentional (e.g. all notes deleted), so never resurrect old text.
    const memos = [], memoIds = new Set();
    if (Array.isArray(t.memos)) {
      for (const note of t.memos) {
        if (!note || typeof note.id !== 'string' || !note.id || memoIds.has(note.id) || typeof note.text !== 'string') continue;
        memoIds.add(note.id);
        memos.push({id:note.id, title:typeof note.title==='string'?note.title.slice(0,80):'', text:note.text,
          updatedAt:Number.isFinite(note.updatedAt)&&note.updatedAt>=0&&note.updatedAt<=8640000000000000?note.updatedAt:0});
      }
    } else if (typeof t.memo === 'string' && t.memo.length) {
      memos.push({id:'legacy-memo',title:'기존 메모',text:t.memo,updatedAt:0});
      memoIds.add('legacy-memo');
    }
    const activeMemoId = memoIds.has(t.activeMemoId)?t.activeMemoId:(!Array.isArray(t.memos)&&memos.length?memos[0].id:null);
    next.tools = { memos, activeMemoId, todos: Array.isArray(t.todos) ? t.todos.filter(x => x && typeof x.id === 'string' && typeof x.text === 'string') : [],
      timer: { ...base.tools.timer, ...(t.timer || {}) }, shortcuts, lunch: {menus,last:menus.includes(t.lunch?.last)?t.lunch.last:''} };
    const tm = next.tools.timer;
    for (const key of ['duration','remaining']) if (!Number.isFinite(tm[key]) || tm[key] < (key==='duration'?60:0) || tm[key] > 86400) tm[key] = base.tools.timer[key]; else tm[key]=Math.round(tm[key]);
    if (!Number.isFinite(tm.deadline)) tm.deadline = null;
    return migrate(next, saved);
  }

  /** v1 -> v2 -> v3 -> v4 -> v5. 기존 설정은 보존하고 모양만 바꾼다.
     v3 -> v4(원본/누끼 분리)와 v4 -> v5(프레임 값 버리기)는
     merge() 의 normalizeFavorite 가 맡는다. */
  // Four-column launcher: explicit grid coordinates, stable first-fit fallback.
  const WIDGET_SIZES = { square:[2,2], wide:[4,2], large:[4,3], compact:[2,1] };
  const isWidget = id => id === 'work' || id === 'photo';
  function dimensions(h,id) { return isWidget(id) ? WIDGET_SIZES[h.sizes[id]] || WIDGET_SIZES.square : [1,1]; }
  function layoutPlan(h) {
    const ids = h.order.filter(id => !h.dock.includes(id)), result = {}, used = new Set();
    const fits = (c,r,w,hh) => Number.isInteger(c) && Number.isInteger(r) && c>=1 && r>=1 && c+w<=5 && r+hh<=31 &&
      Array.from({length:hh},(_,y)=>Array.from({length:w},(_,x)=>!used.has((r+y)+':'+(c+x)))).every(a=>a.every(Boolean));
    function put(id,c,r) {
      const [w,hh]=dimensions(h,id); if(!fits(c,r,w,hh)) return false;
      result[id]={col:c,row:r,w,h:hh}; for(let y=0;y<hh;y++)for(let x=0;x<w;x++)used.add((r+y)+':'+(c+x));
      return true;
    }
    for(const id of ids) { const p=h.positions[id]; if(p)put(id,p.col,p.row); }
    for(const id of ids) if(!result[id]) { outer: for(let r=1;r<=30;r++)for(let c=1;c<=4;c++)if(put(id,c,r))break outer; }
    return result;
  }
  function placeTile(h,id,col,row) {
    if(!h.order.includes(id))return false;
    const [w,hh]=dimensions(h,id);
    if(!Number.isInteger(col)||!Number.isInteger(row)||col<1||row<1||col+w>5||row+hh>31)return false;
    const plan=layoutPlan(h), positions={};
    for(const [other,p] of Object.entries(plan)) {
      if(other!==id && !(col<p.col+p.w && col+w>p.col && row<p.row+p.h && row+hh>p.row)) positions[other]={col:p.col,row:p.row};
    }
    h.dock=h.dock.filter(x=>x!==id); h.positions={...positions,[id]:{col,row}};
    h.positions=Object.fromEntries(Object.entries(layoutPlan(h)).map(([key,p])=>[key,{col:p.col,row:p.row}]));
    return true;
  }
  function migrate(next, saved) {
    // 남은 연차 숫자만 있던 시절 -> 올해 총 연차로 옮긴다 (사용 내역은 없음)
    if (typeof saved.leave === 'number' && !saved.leaveByYear) {
      next.leaveByYear[String(new Date().getFullYear())] = {
        total: saved.leave,
        entries: [],
      };
    }
    delete next.leave;

    // character: 'cat' 같은 문자열만 있던 시절 -> characterSettings 로
    if (typeof saved.character === 'string' && !saved.characterSettings) {
      next.characterSettings = {
        type: 'default', selectedId: saved.character, scale: 1, offsetX: 0, offsetY: 0,
      };
    }
    delete next.character;

    // v2 -> v3: 캐릭터 한 개 -> 최애 프로필. 올린 이미지는 하나도 지우지 않는다.
    if (!Array.isArray(saved.favorites)) {
      const cs = next.characterSettings;
      next.favorites = [blankFavorite({ id: BASE_ID, name: BASE_NAME, createdAt: 0 })];
      if (cs.type === 'none') {
        next.characterSettings.type = 'none';
      } else if (cs.type === 'custom' && cs.selectedId) {
        // 이미지는 IndexedDB 에 있다 — 프로필은 목록을 읽은 뒤 만든다
        next.favoriteSettings.pendingImport = true;
        next.favoriteSettings.activeFavoriteId = '';
        next.characterSettings.type = 'favorite';
      } else {
        next.favoriteSettings.activeFavoriteId = BASE_ID;
        next.characterSettings.type = 'favorite';
      }
      // 옛 업로드가 더 있을 수 있으니 목록을 한 번 훑게 한다
      next.favoriteSettings.pendingImport = true;
      next.favoriteSettings.importSelectedId = cs.selectedId || '';
    }
    delete next.characterSettings.selectedId;

    // v8 에서 처음 설정 화면이 생겼다. 이미 쓰고 있던 사람에게 다시 묻지 않는다.
    if (saved && (saved.schemaVersion || 0) < 8) next.onboarded = true;

    // v10: 이전 홈 기본값(하트)은 프레임 없음으로 한 번만 전환한다.
    // 이전 버전에서 직접 선택한 하트와 기본 하트를 구분할 수 없으므로 동일하게 전환.
    if ((saved.schemaVersion || 0) < 10 && next.home.photoFrame === 'heart') next.home.photoFrame = 'none';

    // v14: 이전에는 홈 사진 미지정 시 접기 캐릭터를 함께 표시했다.
    // 당시 표시 중이던 이미지 버전을 고정하여 이후에는 독립적으로 관리한다.
    if ((saved.schemaVersion || 0) < 14 && !next.home.photoId && next.characterSettings.type !== 'none') {
      const fs = next.favoriteSettings;
      const pick = (fs.rotationMode === 'daily' && next.favorites.find(f=>f.id===fs.daily.favoriteId))
        || next.favorites.find(f=>f.id===fs.activeFavoriteId) || next.favorites[0];
      const id = pick && (pick.activeVersion === 'edited' ? pick.editedImageId : pick.activeVersion === 'processed' ? pick.processedImageId : pick.originalImageId);
      if (typeof id === 'string' && id) next.home.photoId = id;
    }
    next.schemaVersion = SCHEMA_VERSION;
    return next;
  }

  let state = null;

  function load() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(KEY));
    } catch (err) {
      saved = null;
    }
    const wasVersion = saved && saved.schemaVersion;
    state = merge(saved);

    if (!saved) state.clipboard = seedClipboard();
    // 모양이 바뀌었으면 정리된 상태를 바로 써둔다 — 옛 키가 저장본에 남지 않게
    else if (wasVersion !== SCHEMA_VERSION) save();

    // 달이 바뀌면 사용 횟수를 리셋한다 ("이번 달 N회")
    const nowKey = monthKey();
    if (state.clipboardMonth !== nowKey) {
      state.clipboardMonth = nowKey;
      state.clipboard.forEach((item) => { item.useCount = 0; });
      if (saved) save();
    }
    return state;
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      return false;
    }
  }

  function get() {
    return state || load();
  }

  function update(fn) {
    fn(get());
    save();
  }

  // Memo-only transaction: do not report a successful write when storage is full.
  function commitMemos(memos, activeMemoId) {
    const t=get().tools, old=t.memos, selected=t.activeMemoId;
    t.memos=memos;t.activeMemoId=activeMemoId;
    if (save()) return true;
    t.memos=old;t.activeMemoId=selected;
    return false;
  }
  function memoWrite(id,title,text) {
    const t=get().tools, existing=t.memos.find(n=>n.id===id);
    if (id && !existing) return {ok:false,id};
    title=String(title||'').slice(0,80);text=String(text||'');
    if (!existing && !title.trim() && !text.trim()) return {ok:true,id:null};
    if (existing && existing.title===title && existing.text===text) return {ok:true,id};
    if (!existing) { do { id=makeId(); } while(t.memos.some(n=>n.id===id)); }
    const note={id,title,text,updatedAt:Date.now()};
    const memos=[note,...t.memos.filter(n=>n.id!==id)];
    return {ok:commitMemos(memos,id),id};
  }
  function memoSelect(id) {
    const t=get().tools;
    if (id!==null && !t.memos.some(n=>n.id===id)) return false;
    return id===t.activeMemoId || commitMemos(t.memos,id);
  }
  function memoRemove(id) {
    const t=get().tools;
    if(!t.memos.some(n=>n.id===id))return false;
    return commitMemos(t.memos.filter(n=>n.id!==id),t.activeMemoId===id?null:t.activeMemoId);
  }

  // Restore the shipped creator preset, not the generic migration defaults.
  // Appearance is a separate operation: never clear IndexedDB or work data.
  function firstRunAppearance() { return JSON.parse(JSON.stringify(FIRST_RUN_APPEARANCE)); }

  function restoreAppearance() {
    const st=get(), preset=merge(null);
    const previous={home:st.home,theme:st.theme,characterSettings:st.characterSettings,
      favorites:st.favorites,favoriteSettings:st.favoriteSettings,tools:st.tools};
    const base=preset.favorites[0];
    st.home=preset.home;
    st.theme=preset.theme;
    st.characterSettings=preset.characterSettings;
    st.favorites=st.favorites.map(f=>f.id===BASE_ID
      ? {...f,accentColor:base.accentColor,showName:base.showName}
      : f);
    if(!st.favorites.some(f=>f.id===BASE_ID))st.favorites.unshift(base);
    st.favoriteSettings={...st.favoriteSettings,
      activeFavoriteId:BASE_ID,rotationMode:'fixed',
      daily:preset.favoriteSettings.daily,dailyQuote:preset.favoriteSettings.dailyQuote,
      decoration:preset.favoriteSettings.decoration,decorationLevel:preset.favoriteSettings.decorationLevel};
    // Keep saved links, but remove their custom launcher placement for an exact preset.
    st.tools={...st.tools,shortcuts:st.tools.shortcuts.map(x=>({...x,pinned:false}))};
    if(save())return true;
    Object.assign(st,previous);
    return false;
  }

  function reset() {
    try {
      localStorage.removeItem(KEY);
    } catch (err) { /* noop */ }
    state = merge(null);
    state.clipboard = seedClipboard();
    state.clipboardMonth = monthKey();
    return state;
  }

  DESK.store = {
    load, save, get, update, reset, restoreAppearance, firstRunAppearance, makeId, monthKey, memoWrite, memoSelect, memoRemove,
    DEFAULTS, BASE_ID, blankFavorite, layoutPlan, placeTile, dimensions, isWidget, shortcutUrl,
  };
})(window.DESK);
