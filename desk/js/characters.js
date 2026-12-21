/* 캐릭터 렌더링 — 강아지 마스코트 이미지(WebP 1x/2x).
   원본 PNG는 assets/characters/original/ 에 보존되어 있다.
   이미지 로딩이 실패하면 아래 SVG 폴백으로 대체된다. */
(function (DESK) {
  'use strict';

  const BASE = 'assets/characters/web/';
  const FADE_MS = 180;

  // activity -> 파일명
  const FILES = {
    before_work: 'dog-before-work',
    commute: 'dog-commute',
    working: 'dog-working',
    working2: 'dog-working2',
    hungry: 'dog-hungry',
    sleepy: 'dog-sleepy',
    offwork_soon: 'dog-offwork-soon',
    overtime: 'dog-overtime',
    day_off: 'dog-day-off',
    payday_before: 'dog-payday-before',
  };

  const LABELS = {
    before_work: '출근 전인 강아지 캐릭터',
    commute: '출근 중인 강아지 캐릭터',
    working: '일하는 중인 강아지 캐릭터',
    working2: '서류를 보는 강아지 캐릭터',
    hungry: '배고픈 강아지 캐릭터',
    sleepy: '졸린 강아지 캐릭터',
    offwork_soon: '퇴근이 가까워진 강아지 캐릭터',
    overtime: '야근 중인 강아지 캐릭터',
    day_off: '쉬는 날의 강아지 캐릭터',
    payday_before: '월급날을 기다리는 강아지 캐릭터',
  };

  // 이미지가 안 뜰 때 쓰는 SVG 표정 매핑
  const FALLBACK_MOOD = {
    before_work: 'sleepy',
    commute: 'fine',
    working: 'fine',
    working2: 'fine',
    hungry: 'hungry',
    sleepy: 'sleepy',
    offwork_soon: 'happy',
    overtime: 'tired',
    day_off: 'happy',
    payday_before: 'tired',
  };

  function safe(activity) {
    return FILES[activity] ? activity : 'working';
  }

  function imgHTML(name, className, alt) {
    return (
      '<img class="' + className + '" draggable="false" decoding="async" ' +
      'alt="' + (alt || '') + '" ' +
      'src="' + BASE + '1x/' + name + '.webp" ' +
      'srcset="' + BASE + '1x/' + name + '.webp 1x, ' + BASE + '2x/' + name + '.webp 2x">'
    );
  }

  function customHTML(url) {
    return '<img class="char-base" draggable="false" decoding="async" alt="내 캐릭터" src="' + url + '">';
  }

  // 크기 0.8~1.2, 가로 -24~24px, 세로 -12~12px.
  // 가로는 ±40 에서 카드가 잘려 24 로 줄였다.
  // 세로는 아래로 내리면 출근/퇴근 라벨 줄, 위로 올리면 카드 위쪽에 닿아
  // 크게(1.2) 에서도 양쪽 모두 여유가 남는 12 로 잡는다.
  const MAX_OFFSET_X = 24;
  const MAX_OFFSET_Y = 12;
  const clampScale = (v) => Math.min(1.2, Math.max(0.8, Number(v) || 1));
  const clampBy = (v, max) => Math.min(max, Math.max(-max, Math.round(Number(v) || 0)));
  const clampOffset = (v) => clampBy(v, MAX_OFFSET_X);
  const clampOffsetY = (v) => clampBy(v, MAX_OFFSET_Y);

  /**
   * 무엇을 그릴지 정한다.
   * imageId 는 최애가 지금 쓰기로 한 쪽(원본 또는 배경 제거본)의 id.
   * 비어 있으면 시간대별로 바뀌는 기본 강아지를 쓴다.
   */
  function resolve(settings, activity, favorite, imageId, imageUrl) {
    const s = settings || {};
    if (s.type === 'none' || !favorite) return { type: 'none' };
    if (imageId) {
      if (!imageUrl) return { type: 'none' };
      return { type: 'custom', id: imageId, url: imageUrl };
    }
    return { type: 'default', activity: safe(activity) };
  }

  // ---- SVG 폴백 (이미지 로딩 실패 시) ----
  const L = 'var(--char-line)';
  const FILL = 'var(--char-fill)';
  const BODY = 'var(--char-body)';
  const stroke = 'fill="none" stroke="' + L + '" stroke-width="2.2" stroke-linecap="round"';
  const blush =
    '<circle cx="31" cy="56" r="4.5" fill="' + BODY + '" opacity="0.9"/>' +
    '<circle cx="69" cy="56" r="4.5" fill="' + BODY + '" opacity="0.9"/>';

  const FACES = {
    fine:
      '<circle cx="41" cy="46" r="3.2" fill="' + L + '"/><circle cx="59" cy="46" r="3.2" fill="' + L + '"/>' +
      '<path d="M44.5 56 q5.5 5 11 0" ' + stroke + '/>',
    hungry:
      blush +
      '<circle cx="41" cy="46" r="3.2" fill="' + L + '"/><circle cx="59" cy="46" r="3.2" fill="' + L + '"/>' +
      '<ellipse cx="50" cy="57" rx="3.6" ry="4.4" fill="' + L + '" opacity="0.8"/>',
    sleepy:
      '<path d="M36.5 46 q4.5 4.5 9 0" ' + stroke + '/><path d="M54.5 46 q4.5 4.5 9 0" ' + stroke + '/>' +
      '<path d="M46 57 q4 3.5 8 0" ' + stroke + '/>',
    happy:
      blush +
      '<path d="M36.5 48 q4.5 -6 9 0" ' + stroke + '/><path d="M54.5 48 q4.5 -6 9 0" ' + stroke + '/>' +
      '<path d="M43 54 q7 10 14 0 Z" fill="' + L + '" opacity="0.72"/>',
    tired:
      '<path d="M36.5 45 h9" ' + stroke + '/><path d="M54.5 45 h9" ' + stroke + '/>' +
      '<path d="M43.5 58 q3.2 -3.4 6.5 0 q3.2 3.4 6.5 0" ' + stroke + '/>',
  };

  function fallbackSVG(activity) {
    const face = FACES[FALLBACK_MOOD[safe(activity)]] || FACES.fine;
    return (
      '<svg class="char-fallback" viewBox="0 0 100 112" aria-hidden="true" focusable="false">' +
      '<ellipse cx="50" cy="106" rx="25" ry="4" fill="' + L + '" opacity="0.1"/>' +
      '<rect x="32" y="70" width="36" height="34" rx="16" fill="' + BODY + '" stroke="' + L + '" stroke-width="2.2"/>' +
      '<ellipse cx="24" cy="48" rx="8" ry="17" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.2"/>' +
      '<ellipse cx="76" cy="48" rx="8" ry="17" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.2"/>' +
      '<circle cx="50" cy="48" r="26" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.4"/>' +
      '<ellipse cx="50" cy="55" rx="15" ry="11" fill="' + BODY + '" opacity="0.55"/>' +
      face +
      '</svg>'
    );
  }

  // 이미지가 깨지면 그 자리를 SVG 로 바꾼다
  function wireFallback(root) {
    const img = root.querySelector('.char-base');
    if (!img) return;
    img.addEventListener('error', () => {
      img.insertAdjacentHTML('afterend', fallbackSVG(root.dataset.activity));
      img.remove();
    }, { once: true });
  }

  function layerHTML(activity) {
    const act = safe(activity);
    return imgHTML(FILES[act], 'char-base', LABELS[act]);
  }

  /** 정적인 자리(말풍선 옆, 초기 설정)에 한 장만 그린다. */
  function insert(box, activity) {
    if (!box) return;
    box.classList.add('char-stage');
    box.innerHTML = '';
    const layer = document.createElement('div');
    layer.className = 'char-layer is-on';
    layer.dataset.activity = safe(activity);
    layer.innerHTML = layerHTML(activity);
    box.appendChild(layer);
    wireFallback(layer);
  }

  /** 상태가 바뀌면 crossfade 로 교체하는 무대. */
  function stage(box) {
    box.classList.add('char-stage');
    box.innerHTML = '';
    let currentKey = null;
    let currentLayer = null;

    /** 문자열(기본 캐릭터 activity) 또는 {type,...} 둘 다 받는다 */
    function set(input) {
      const spec = typeof input === 'string' ? { type: 'default', activity: input } : (input || {});
      const type = spec.type === 'none' || spec.type === 'custom' ? spec.type : 'default';
      const act = safe(spec.activity);
      const key = type === 'custom' ? 'custom:' + spec.url
        : type === 'none' ? 'none' : 'default:' + act;
      if (key === currentKey) return;
      currentKey = key;

      if (type === 'none') {
        box.innerHTML = '';
        currentLayer = null;
        return;
      }

      const layer = document.createElement('div');
      layer.className = 'char-layer';
      layer.dataset.activity = act;
      layer.innerHTML = type === 'custom' ? customHTML(spec.url) : layerHTML(act);
      box.appendChild(layer);
      if (type === 'default') wireFallback(layer);

      const prev = currentLayer;
      currentLayer = layer;

      const reveal = () => {
        requestAnimationFrame(() => {
          layer.classList.add('is-on');
          if (prev) {
            prev.classList.remove('is-on');
            setTimeout(() => prev.remove(), FADE_MS + 60);
          }
        });
      };

      const img = layer.querySelector('.char-base');
      if (!img || img.complete) reveal();
      else {
        img.addEventListener('load', reveal, { once: true });
        img.addEventListener('error', reveal, { once: true });
      }
    }

    /** 크기/위치를 CSS 변수로. 변수는 slot 에 올려서
       offset 래퍼는 X/Y 를, 이미지 레이어는 scale 을 각각 따로 쓴다. */
    function transform(settings) {
      const s = settings || {};
      const target = box.closest('.character-slot') || box;
      target.style.setProperty('--char-scale', String(clampScale(s.scale)));
      target.style.setProperty('--char-x', clampOffset(s.offsetX) + 'px');
      target.style.setProperty('--char-y', clampOffsetY(s.offsetY) + 'px');
    }

    return { set, transform };
  }

  DESK.characters = {
    ACTIVITIES: Object.keys(FILES),
    FILES,
    LABELS,
    insert,
    stage,
    fallbackSVG,
    resolve,
    clampScale,
    clampOffset,
    clampOffsetY,
    MAX_OFFSET_X,
    MAX_OFFSET_Y,
  };
})(window.DESK);
