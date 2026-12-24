/* 사용자가 올린 캐릭터 이미지 저장소 (IndexedDB).
   localStorage 에는 넣지 않는다 — blob 은 전부 여기에. */
(function (DESK) {
  'use strict';

  const NAME = 'ccojik-web-preview';
  const VERSION = 1;
  const STORE = 'characters';

  let supported = typeof indexedDB !== 'undefined' && indexedDB !== null;
  let dbPromise = null;

  function open() {
    if (!supported) return Promise.reject(new Error('IndexedDB 사용 불가'));
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      let req;
      try {
        req = indexedDB.open(NAME, VERSION);
      } catch (err) {
        supported = false;
        reject(err);
        return;
      }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        supported = false;
        reject(req.error || new Error('IndexedDB 열기 실패'));
      };
      req.onblocked = () => reject(new Error('IndexedDB 차단됨'));
    });
    return dbPromise;
  }

  function request(mode, fn) {
    return open().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
      let result;
      if (req) {
        req.onsuccess = () => { result = req.result; };
        req.onerror = () => reject(req.error);
      }
      // A successful request can still be rolled back; only report success on commit.
      tx.oncomplete = () => resolve(result);
    }));
  }

  function makeId() {
    return 'char-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /** 사용자가 고른 파일을 그대로(blob) 저장한다 — 원본. */
  function add(file, name) {
    const record = {
      id: makeId(),
      name: name || file.name || '내 캐릭터',
      mimeType: file.type,
      blob: file,
      type: 'original',
      sourceImageId: null,
      createdAt: Date.now(),
    };
    return request('readwrite', (store) => store.put(record)).then(() => record);
  }

  /** 앱이 만들어낸 blob(배경 제거 결과)을 저장한다. 원본은 건드리지 않는다. */
  function put(blob, meta) {
    const m = meta || {};
    const record = {
      id: makeId(),
      name: m.name || '배경 제거',
      mimeType: blob.type || 'image/png',
      blob,
      type: m.type || 'backgroundRemoved',
      sourceImageId: m.sourceImageId || null,
      createdAt: Date.now(),
    };
    return request('readwrite', (store) => store.put(record)).then(() => record);
  }

  function list() {
    return request('readonly', (store) => store.getAll())
      .then((rows) => (rows || []).sort((a, b) => a.createdAt - b.createdAt));
  }

  // Bundled defaults use immutable local bytes, even offline/file://.
  // They are separate from personal IndexedDB records and never deleted by user resets.
  function get(id) {
    const assets=window.DESK_PRESET_IMAGES;
    if(assets && Object.prototype.hasOwnProperty.call(assets,id)) {
      try {
        const data=assets[id], comma=data.indexOf(','), mime=data.slice(5,data.indexOf(';'));
        const bytes=atob(data.slice(comma+1)), buffer=new Uint8Array(bytes.length);
        for(let i=0;i<bytes.length;i++)buffer[i]=bytes.charCodeAt(i);
        return Promise.resolve({id,name:'기본 꾸미기 이미지',mimeType:mime,blob:new Blob([buffer],{type:mime}),type:'preset-image',sourceImageId:null,createdAt:0});
      } catch(err) { return Promise.reject(err); }
    }
    return request('readonly', (store) => store.get(id));
  }

  function remove(id) {
    return request('readwrite', (store) => store.delete(id));
  }

  /** 저장된 이미지를 전부 지운다. 설정 > 전체 초기화에서만 부른다. */
  function clear() {
    if (!supported) return Promise.resolve(0);
    return list()
      .then((rows) => request('readwrite', (store) => store.clear()).then(() => rows.length));
  }

  /** 열어보고 실제로 쓸 수 있는지 확인. 실패해도 앱은 계속 동작해야 한다. */
  function probe() {
    if (!supported) return Promise.resolve(false);
    return open().then(() => true).catch(() => false);
  }

  DESK.db = {
    add, put, list, get, remove, clear, probe,
    get supported() { return supported; },
  };
})(window.DESK);
