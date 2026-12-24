/* 최애 프로필 — 여러 명 저장, 표시 방식(고정/실행마다/하루마다), 한마디 고르기.
   이미지 자체는 IndexedDB(db.js)에, 프로필 JSON 만 localStorage 에 둔다. */
(function (DESK) {
  'use strict';

  const MAX = 10;
  const MAX_QUOTES = 10;
  const QUOTE_LEN = 40;
  const NAME_LEN = 20;

  const ROTATION_MODES = ['fixed', 'launch', 'daily'];
  const QUOTE_MODES = ['first', 'launch', 'daily'];

  // "실행할 때 랜덤" 은 창을 연 동안에는 바뀌지 않는다
  let launchPick = null;
  let launchQuote = null;

  const pad = (n) => String(n).padStart(2, '0');
  const todayKey = (d) => {
    const t = d || new Date();
    return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate());
  };
  const settings = () => DESK.store.get().favoriteSettings;
  // 깨진 항목이 섞여 있어도 그냥 건너뛴다 (PART 52: 0명이어도 에러 금지)
  const list = () => (DESK.store.get().favorites || []).filter((f) => f && f.id);
  const get = (id) => list().find((f) => f.id === id) || null;
  const isBase = (f) => !!f && f.id === DESK.store.BASE_ID;

  /** 지금 화면에 쓸 이미지 id — 사용자가 고른 쪽을 그대로 따른다 */
  const activeImageId = (fav) => {
    if (!fav) return null;
    if (fav.activeVersion === 'edited' && fav.editedImageId) return fav.editedImageId;
    if (fav.activeVersion === 'processed' && fav.processedImageId) return fav.processedImageId;
    return fav.originalImageId || null;
  };
  /** 배경을 지운 쪽의 이미지 — 손본 게 있으면 그걸 쓴다 */
  const cutImageId = (fav) => (fav ? fav.editedImageId || fav.processedImageId || null : null);
  /** 이 최애가 붙잡고 있는 이미지 전부 (원본 + 누끼 + 보정본) */
  const imageIdsOf = (fav) =>
    [fav.originalImageId, fav.processedImageId, fav.editedImageId].filter(Boolean);

  /** 문자열 하나로 그 날의 숫자를 뽑는다 (같은 날엔 같은 값) */
  function hash(str) {
    let h = 0;
    for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) % 100000;
    return h;
  }

  /** 지금 화면에 보여줄 최애. 하나도 없으면 null (PART 52) */
  function active() {
    const all = list();
    if (!all.length) return null;
    if (all.length === 1) return all[0];

    const s = settings();
    const mode = ROTATION_MODES.indexOf(s.rotationMode) === -1 ? 'fixed' : s.rotationMode;

    if (mode === 'launch') {
      if (!launchPick || !get(launchPick)) {
        launchPick = all[Math.floor(Math.random() * all.length)].id;
      }
      return get(launchPick);
    }
    if (mode === 'daily') {
      const key = todayKey();
      if (s.daily.date !== key || !get(s.daily.favoriteId)) {
        // 날짜가 바뀔 때만 다시 고른다 — 같은 날 다시 열어도 그대로 (PART 6)
        const pick = all[hash(key) % all.length];
        DESK.store.update((st) => {
          st.favoriteSettings.daily = { date: key, favoriteId: pick.id };
        });
        return pick;
      }
      return get(s.daily.favoriteId);
    }
    return get(s.activeFavoriteId) || all[0];
  }

  /** 홈/미리보기에 쓸 한마디. 없으면 null -> 기존 꼬직 상태문구를 쓴다 */
  function quoteOf(fav) {
    if (!fav || !Array.isArray(fav.quotes) || !fav.quotes.length) return null;
    const quotes = fav.quotes;
    if (quotes.length === 1) return quotes[0];
    const mode = QUOTE_MODES.indexOf(fav.quoteMode) === -1 ? 'daily' : fav.quoteMode;
    if (mode === 'first') return quotes[0];
    if (mode === 'launch') {
      if (launchQuote == null || launchQuote.id !== fav.id || launchQuote.i >= quotes.length) {
        launchQuote = { id: fav.id, i: Math.floor(Math.random() * quotes.length) };
      }
      return quotes[launchQuote.i];
    }
    const key = todayKey();
    const s = settings();
    if (s.dailyQuote.date !== key || s.dailyQuote.favoriteId !== fav.id) {
      const i = hash(key + fav.id) % quotes.length;
      DESK.store.update((st) => {
        st.favoriteSettings.dailyQuote = { date: key, favoriteId: fav.id, index: i };
      });
      return quotes[i];
    }
    return quotes[Math.min(s.dailyQuote.index, quotes.length - 1)];
  }

  function add(imageId) {
    const all = list();
    if (all.length >= MAX) return null;
    const fav = DESK.store.blankFavorite({ originalImageId: imageId || null });
    DESK.store.update((st) => {
      st.favorites.push(fav);
      st.favoriteSettings.activeFavoriteId = fav.id;
      st.favoriteSettings.rotationMode = 'fixed';
      st.characterSettings.type = 'favorite';
    });
    return fav;
  }

  function update(id, fn) {
    DESK.store.update((st) => {
      const fav = st.favorites.find((f) => f.id === id);
      if (fav) fn(fav);
    });
  }

  function select(id) {
    if (!get(id)) return;
    DESK.store.update((st) => {
      st.favoriteSettings.activeFavoriteId = id;
      st.favoriteSettings.rotationMode = 'fixed';
      st.characterSettings.type = 'favorite';
    });
  }

  /** 그 이미지를 다른 최애도 쓰고 있는지 (PART 50) */
  function imageInUse(imageId, exceptId) {
    if (!imageId) return true;
    // 이전 홈 사진과 공유하던 불변 이미지도 삭제하지 않는다.
    if (DESK.store.get().home?.photoId === imageId) return true;
    return list().some((f) => f.id !== exceptId && imageIdsOf(f).indexOf(imageId) !== -1);
  }

  /** 이미지 교체 — 새 원본으로 처음부터 시작한다. 아무도 안 쓰게 된 옛 이미지 id 를 돌려준다. */
  function setOriginal(id, imageId) {
    const fav = get(id);
    if (!fav) return [];
    const old = imageIdsOf(fav);
    update(id, (f) => {
      f.originalImageId = imageId;
      f.processedImageId = null;
      f.editedImageId = null;
      f.activeVersion = 'original';
    });
    return old.filter((x) => x !== imageId && !imageInUse(x));
  }

  /**
   * 자동 배경 제거 결과를 붙이고 바로 그쪽을 쓴다.
   * 원본은 그대로 두고, 전에 손본 보정본은 짝이 맞지 않으므로 떼어낸다.
   * 떼어낸 보정본 id 를 돌려주니 호출한 쪽에서 정리하면 된다.
   */
  function setProcessed(id, imageId) {
    const fav = get(id);
    const old = fav ? [fav.processedImageId, fav.editedImageId].filter(Boolean) : [];
    update(id, (f) => {
      f.processedImageId = imageId;
      f.editedImageId = null;
      f.activeVersion = 'processed';
    });
    return old.filter((x) => x !== imageId && !imageInUse(x));
  }

  /** 부분 복구 결과. 자동 누끼본은 그대로 두고 새 보정본을 쓴다. */
  function setEdited(id, imageId) {
    const fav = get(id);
    const stale = fav && fav.editedImageId ? fav.editedImageId : null;
    update(id, (f) => {
      f.editedImageId = imageId;
      f.activeVersion = 'edited';
    });
    return stale && stale !== imageId && !imageInUse(stale) ? [stale] : [];
  }

  /** 원본 <-> 배경 제거 전환. 만들어 둔 이미지는 어느 쪽도 지우지 않는다. */
  function setVersion(id, version) {
    update(id, (f) => {
      if (version !== 'cut') { f.activeVersion = 'original'; return; }
      if (f.editedImageId) f.activeVersion = 'edited';
      else if (f.processedImageId) f.activeVersion = 'processed';
      else f.activeVersion = 'original';
    });
  }

  /** 삭제. 쓰지 않게 된 이미지는 같이 지운다. 기본 캐릭터는 지우지 않는다. */
  function remove(id) {
    const fav = get(id);
    if (!fav || isBase(fav)) return Promise.resolve(false);
    const orphans = imageIdsOf(fav).filter((x) => !imageInUse(x, id));

    DESK.store.update((st) => {
      st.favorites = st.favorites.filter((f) => f.id !== id);
      const s = st.favoriteSettings;
      if (s.activeFavoriteId === id) {
        // 다음 최애로 넘어가고, 하나도 없으면 캐릭터 없음 (PART 51)
        const next = st.favorites[0];
        s.activeFavoriteId = next ? next.id : '';
        if (!next) st.characterSettings.type = 'none';
      }
      if (s.daily.favoriteId === id) s.daily = { date: '', favoriteId: '' };
      if (s.dailyQuote.favoriteId === id) s.dailyQuote = { date: '', favoriteId: '', index: 0 };
    });
    if (launchPick === id) launchPick = null;
    if (launchQuote && launchQuote.id === id) launchQuote = null;

    if (!orphans.length) return Promise.resolve(true);
    return Promise.all(orphans.map((x) => DESK.db.remove(x).catch(() => null)))
      .then(() => true).catch(() => true);
  }

  /** 옛 버전에서 올려둔 이미지를 최애 프로필로 옮긴다 (한 번만) */
  function importImages(rows) {
    const s = settings();
    if (!s.pendingImport) return false;
    const want = s.importSelectedId || '';
    let picked = '';
    DESK.store.update((st) => {
      (rows || []).filter((row) => row.type !== 'backgroundRemoved' && !String(row.type).startsWith('home-')).forEach((row) => {
        if (st.favorites.some((f) => f.originalImageId === row.id)) return;
        if (st.favorites.length >= MAX) return;
        const fav = DESK.store.blankFavorite({
          originalImageId: row.id, createdAt: row.createdAt || Date.now(),
        });
        st.favorites.push(fav);
        if (row.id === want) picked = fav.id;
      });
      const fs = st.favoriteSettings;
      if (picked) fs.activeFavoriteId = picked;
      if (!fs.activeFavoriteId || !st.favorites.some((f) => f.id === fs.activeFavoriteId)) {
        fs.activeFavoriteId = st.favorites[0] ? st.favorites[0].id : '';
      }
      fs.pendingImport = false;
      delete fs.importSelectedId;
    });
    return true;
  }

  DESK.favorites = {
    MAX, MAX_QUOTES, QUOTE_LEN, NAME_LEN,
    ROTATION_MODES, QUOTE_MODES,
    list, get, active, quoteOf, add, update, select, remove,
    activeImageId, cutImageId, setOriginal, setProcessed, setEdited, setVersion,
    imageInUse, importImages, isBase, todayKey,
  };
})(window.DESK);
